import { createHash } from "node:crypto";

import { observationRef } from "../../src/harness/scenarios.js";
import { asNumber, asRecord, asString, parseMeasurementTime, readLatestTelemetry } from "../../src/harness/telemetry.js";
import { formatAtlasTime } from "../../src/lib/time.js";
import type {
  FusionModel,
  FusionSession,
  JSONValue,
  ModelResult,
  ObservationRef,
  ScenarioObservation,
} from "../../src/harness/types.js";

const EARTH_RADIUS_M = 6371008.8;
const ASSOCIATION_TIME_WINDOW_MS = 8000;
const MAX_ASSOCIATION_DISTANCE_M = 1600;

export const adsbCameraModel: FusionModel = {
  name: "adsb-camera",
  version: "v1",

  createSession(_options?) {
    return new AdsbCameraSession();
  },
};

class AdsbCameraSession implements FusionSession {
  private adsbByIdentity = new Map<string, AdsbObservation[]>();
  private camera: CameraObservation[] = [];

  fuseBatch(observations: ScenarioObservation[]): ModelResult {
    if (observations.length === 0) {
      return { trackUpdates: [], provenance: [] };
    }
    for (const obs of observations) {
      const adsb = parseAdsb(obs);
      if (adsb) {
        const existing = this.adsbByIdentity.get(adsb.identityKey) || [];
        existing.push(adsb);
        existing.sort((a, b) => compareTimeThenID(a.observation, b.observation));
        this.adsbByIdentity.set(adsb.identityKey, existing);
        continue;
      }
      const camera = parseCamera(obs);
      if (camera) {
        this.camera.push(camera);
        this.camera.sort((a, b) => compareTimeThenID(a.observation, b.observation));
      }
    }
    return buildResult(this.adsbByIdentity, this.camera);
  }
}

interface AdsbObservation {
  observation: ScenarioObservation;
  identityKey: string;
  label: string;
  icao24?: string;
  callsign?: string;
  registration?: string;
  aircraftType?: string;
  latitude: number;
  longitude: number;
  altitudeM?: number;
  groundSpeedMps?: number;
  trackDeg?: number;
  uncertaintyRadiusM: number;
  measurementAt: Date;
}

interface CameraObservation {
  observation: ScenarioObservation;
  latitude: number;
  longitude: number;
  uncertaintyRadiusM: number;
  measurementAt: Date;
  classificationConfidence?: number;
}

interface FusedState {
  latitude: number;
  longitude: number;
  observedAt: Date;
  uncertaintyRadiusM: number;
  confidence: number;
}

function buildResult(
  groups: Map<string, AdsbObservation[]>,
  cameraPool: CameraObservation[],
): ModelResult {
  const trackUpdates = [];
  const provenance = [];

  for (const [identityKey, aircraftObs] of groups) {
    const latestAdsb = aircraftObs[aircraftObs.length - 1];
    const associatedCamera = associateCameraSightings(aircraftObs, cameraPool);
    const latestCamera = associatedCamera.at(-1);
    const fused = fuseAircraftState(latestAdsb, associatedCamera);
    const trackId = trackID(identityKey);
    const provenanceObjectId = `fusion_prov_${trackId}`;
    const inputs = [...aircraftObs.map((obs) => observationRef(obs.observation)), ...associatedCamera.map((obs) => observationRef(obs.observation))]
      .sort(compareRefs);
    const telemetry: Record<string, JSONValue> = {
      latitude: fused.latitude,
      longitude: fused.longitude,
      observed_at: formatAtlasTime(fused.observedAt),
      uncertainty_radius_m: fused.uncertaintyRadiusM,
    };
    setOptionalNumber(telemetry, "altitude_m", latestAdsb.altitudeM);
    setOptionalNumber(telemetry, "speed_m_s", latestAdsb.groundSpeedMps);
    setOptionalNumber(telemetry, "heading_deg", latestAdsb.trackDeg);
    const aircraftIdentity: Record<string, JSONValue> = {};
    setOptionalString(aircraftIdentity, "icao24", latestAdsb.icao24);
    setOptionalString(aircraftIdentity, "callsign", latestAdsb.callsign);
    setOptionalString(aircraftIdentity, "registration", latestAdsb.registration);
    setOptionalString(aircraftIdentity, "aircraft_type", latestAdsb.aircraftType);

    trackUpdates.push({
      track_id: trackId,
      provenance_object_id: provenanceObjectId,
      json: {
        components: {
          telemetry,
          status: {
            state: "tracked",
            label: latestAdsb.label,
          },
          fusion_summary: {
            confidence: fused.confidence,
            observed_at: formatAtlasTime(fused.observedAt),
            provenance_object_id: provenanceObjectId,
            source_count: inputs.length,
          },
          custom_aircraft_identity: aircraftIdentity,
          custom_adsb_camera_fusion: {
            adsb_observation_count: aircraftObs.length,
            camera_observation_count: associatedCamera.length,
            latest_adsb_observation_id: latestAdsb.observation.observationId,
            latest_camera_observation_id: latestCamera?.observation.observationId || null,
            method: "identity_gated_camera_position_blend",
          },
        },
      },
    });

    provenance.push({
      track_id: trackId,
      engine_name: adsbCameraModel.name,
      inputs,
      json: {
        kind: "adsb_camera_association",
        adsb_observation_ids: aircraftObs.map((obs) => obs.observation.observationId),
        camera_observation_ids: associatedCamera.map((obs) => obs.observation.observationId),
        association_time_window_ms: ASSOCIATION_TIME_WINDOW_MS,
        max_association_distance_m: MAX_ASSOCIATION_DISTANCE_M,
      },
    });
  }

  return { trackUpdates, provenance };
}

function parseAdsb(observation: ScenarioObservation): AdsbObservation | null {
  const json = asRecord(observation.json);
  if (!json || asString(asRecord(json.source)?.type) !== "adsb") {
    return null;
  }
  const telemetry = readLatestTelemetry(observation.json);
  if (!telemetry || telemetry.kind !== "point") {
    return null;
  }
  const data = telemetry.data;
  const latitude = asNumber(data.latitude);
  const longitude = asNumber(data.longitude);
  if (latitude === undefined || longitude === undefined) {
    throw new Error(`${observation.observationId}: ADS-B point requires latitude and longitude`);
  }
  const entity = asRecord(json.entity);
  const icao24 = asString(entity?.icao24);
  const callsign = asString(entity?.callsign);
  const registration = asString(entity?.registration);
  const identityKey = observation.targetEntityId || icao24 || registration || callsign || observation.observationId;
  return {
    observation,
    identityKey,
    label: callsign || registration || icao24 || identityKey,
    icao24,
    callsign,
    registration,
    aircraftType: asString(entity?.aircraft_type),
    latitude,
    longitude,
    altitudeM: asNumber(data.altitude_m),
    groundSpeedMps: asNumber(data.ground_speed_mps),
    trackDeg: asNumber(data.track_deg),
    uncertaintyRadiusM: asNumber(data.uncertainty_radius_m) ?? 500,
    measurementAt: parseMeasurementTime(telemetry, observation),
  };
}

function parseCamera(observation: ScenarioObservation): CameraObservation | null {
  const json = asRecord(observation.json);
  if (!json || asString(asRecord(json.source)?.type) !== "camera") {
    return null;
  }
  const classification = asRecord(json.classification);
  if (asString(classification?.kind) !== "aircraft") {
    return null;
  }
  const telemetry = readLatestTelemetry(observation.json);
  if (!telemetry || telemetry.kind !== "line_of_bearing") {
    return null;
  }
  const data = telemetry.data;
  const observerLatitude = asNumber(data.observer_latitude);
  const observerLongitude = asNumber(data.observer_longitude);
  const azimuthDeg = asNumber(data.azimuth_deg);
  const estimatedRangeM = asNumber(data.estimated_range_m);
  if (observerLatitude === undefined || observerLongitude === undefined || azimuthDeg === undefined || estimatedRangeM === undefined) {
    throw new Error(`${observation.observationId}: camera bearing requires observer position, azimuth, and estimated_range_m`);
  }
  const elevationDeg = asNumber(data.elevation_deg) ?? 0;
  const horizontalRangeM = Math.max(0, estimatedRangeM * Math.cos(toRadians(elevationDeg)));
  const point = destinationPoint(observerLatitude, observerLongitude, azimuthDeg, horizontalRangeM);
  const rangeUncertaintyM = asNumber(data.range_uncertainty_m) ?? estimatedRangeM * 0.4;
  const angularUncertaintyM = horizontalRangeM * Math.tan(toRadians(asNumber(data.angular_uncertainty_deg) ?? 2));
  return {
    observation,
    latitude: point.latitude,
    longitude: point.longitude,
    uncertaintyRadiusM: Math.max(50, Math.hypot(rangeUncertaintyM, angularUncertaintyM)),
    measurementAt: parseMeasurementTime(telemetry, observation),
    classificationConfidence: asNumber(classification?.confidence),
  };
}

function associateCameraSightings(adsb: AdsbObservation[], camera: CameraObservation[]): CameraObservation[] {
  const associated = [];
  for (const cameraObs of camera) {
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const adsbObs of adsb) {
      const deltaMs = Math.abs(cameraObs.measurementAt.getTime() - adsbObs.measurementAt.getTime());
      if (deltaMs > ASSOCIATION_TIME_WINDOW_MS) {
        continue;
      }
      const distance = haversineMeters(cameraObs.latitude, cameraObs.longitude, adsbObs.latitude, adsbObs.longitude);
      if (distance < bestDistance) {
        bestDistance = distance;
      }
    }
    if (bestDistance <= MAX_ASSOCIATION_DISTANCE_M) {
      associated.push(cameraObs);
    }
  }
  return associated.sort((a, b) => compareTimeThenID(a.observation, b.observation));
}

function fuseAircraftState(latestAdsb: AdsbObservation, camera: CameraObservation[]): FusedState {
  const latestCamera = camera.at(-1);
  if (!latestCamera) {
    return {
      latitude: latestAdsb.latitude,
      longitude: latestAdsb.longitude,
      observedAt: latestAdsb.measurementAt,
      uncertaintyRadiusM: latestAdsb.uncertaintyRadiusM,
      confidence: 0.58,
    };
  }
  const adsbWeight = 1 / Math.max(1, latestAdsb.uncertaintyRadiusM ** 2);
  const cameraWeight = 1 / Math.max(1, latestCamera.uncertaintyRadiusM ** 2);
  const totalWeight = adsbWeight + cameraWeight;
  const latitude = (latestAdsb.latitude * adsbWeight + latestCamera.latitude * cameraWeight) / totalWeight;
  const longitude = (latestAdsb.longitude * adsbWeight + latestCamera.longitude * cameraWeight) / totalWeight;
  const sourceDisagreementM = haversineMeters(latestAdsb.latitude, latestAdsb.longitude, latestCamera.latitude, latestCamera.longitude);
  return {
    latitude,
    longitude,
    observedAt: latestCamera.measurementAt > latestAdsb.measurementAt ? latestCamera.measurementAt : latestAdsb.measurementAt,
    uncertaintyRadiusM: Math.round(Math.max(25, Math.min(latestAdsb.uncertaintyRadiusM, latestCamera.uncertaintyRadiusM) + sourceDisagreementM * 0.15)),
    confidence: round3(Math.max(0.4, Math.min(0.95, 0.72 + camera.length * 0.06 - sourceDisagreementM / 5000))),
  };
}

function destinationPoint(latitude: number, longitude: number, bearingDeg: number, distanceM: number): { latitude: number; longitude: number } {
  const angularDistance = distanceM / EARTH_RADIUS_M;
  const bearing = toRadians(bearingDeg);
  const lat1 = toRadians(latitude);
  const lon1 = toRadians(longitude);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(angularDistance) + Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearing));
  const lon2 = lon1 + Math.atan2(
    Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(lat1),
    Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2),
  );
  return {
    latitude: toDegrees(lat2),
    longitude: ((toDegrees(lon2) + 540) % 360) - 180,
  };
}

function haversineMeters(latA: number, lonA: number, latB: number, lonB: number): number {
  const dLat = toRadians(latB - latA);
  const dLon = toRadians(lonB - lonA);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(latA)) * Math.cos(toRadians(latB)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function compareTimeThenID(a: ScenarioObservation, b: ScenarioObservation): number {
  const byTime = a.observedAt.getTime() - b.observedAt.getTime();
  return byTime || a.observationId.localeCompare(b.observationId);
}

function compareRefs(a: ObservationRef, b: ObservationRef): number {
  return a.observed_at.localeCompare(b.observed_at) || a.observation_id.localeCompare(b.observation_id);
}

function trackID(identityKey: string): string {
  return `track_aircraft_${createHash("sha256").update(identityKey).digest("hex").slice(0, 16)}`;
}

function setOptionalNumber(record: Record<string, JSONValue>, key: string, value: number | undefined): void {
  if (value !== undefined) {
    record[key] = value;
  }
}

function setOptionalString(record: Record<string, JSONValue>, key: string, value: string | undefined): void {
  if (value !== undefined) {
    record[key] = value;
  }
}

function toRadians(deg: number): number {
  return deg * Math.PI / 180;
}

function toDegrees(rad: number): number {
  return rad * 180 / Math.PI;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
