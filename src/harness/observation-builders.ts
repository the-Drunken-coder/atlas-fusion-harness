import { formatAtlasTime } from "../lib/time.js";
import type { JSONValue } from "./types.js";

export interface RawObservation {
  observation_id: string;
  source_asset_id: string;
  target_entity_id?: string;
  observed_at: string;
  arrival_at?: string;
  version: number;
  json: Record<string, JSONValue>;
}

export interface PointObservationOptions {
  observationId: string;
  sourceAssetId: string;
  targetEntityId: string;
  observedAt: Date;
  arrivalAt?: Date;
  version?: number;
  latitude: number;
  longitude: number;
  uncertaintyRadiusM: number;
  altitudeM?: number;
}

export interface BearingObservationOptions {
  observationId: string;
  sourceAssetId: string;
  targetEntityId?: string;
  observedAt: Date;
  arrivalAt?: Date;
  version?: number;
  observerLatitude: number;
  observerLongitude: number;
  observerAltitudeM?: number;
  azimuthDeg: number;
  elevationDeg: number;
  angularUncertaintyDeg?: number;
  estimatedRangeM?: number;
  rangeUncertaintyM?: number;
}

export interface AdsbObservationOptions {
  observationId: string;
  observedAt: Date;
  measuredAt: Date;
  arrivalAt?: Date;
  targetEntityId: string;
  icao24: string;
  callsign: string;
  registration?: string;
  latitude: number;
  longitude: number;
  altitudeM?: number;
  groundSpeedMps?: number;
  trackDeg?: number;
  uncertaintyRadiusM: number;
  latencyMs?: number;
}

export interface CameraObservationOptions {
  observationId: string;
  observedAt: Date;
  measuredAt: Date;
  arrivalAt?: Date;
  cameraId?: string;
  observerLatitude: number;
  observerLongitude: number;
  observerAltitudeM?: number;
  azimuthDeg: number;
  elevationDeg?: number;
  angularUncertaintyDeg?: number;
  estimatedRangeM: number;
  rangeUncertaintyM?: number;
  confidence?: number;
}

export function pointObservation(options: PointObservationOptions): RawObservation {
  const data: Record<string, JSONValue> = {
    latitude: options.latitude,
    longitude: options.longitude,
    uncertainty_radius_m: options.uncertaintyRadiusM,
  };
  if (options.altitudeM !== undefined) {
    data.altitude_m = options.altitudeM;
  }
  return {
    observation_id: options.observationId,
    source_asset_id: options.sourceAssetId,
    target_entity_id: options.targetEntityId,
    observed_at: formatAtlasTime(options.observedAt),
    ...(options.arrivalAt ? { arrival_at: formatAtlasTime(options.arrivalAt) } : {}),
    version: options.version ?? 1,
    json: {
      latest_telemetry: {
        observed_at: formatAtlasTime(options.observedAt),
        kind: "point",
        data,
      },
    },
  };
}

export function bearingObservation(options: BearingObservationOptions): RawObservation {
  const data: Record<string, JSONValue> = {
    observer_latitude: options.observerLatitude,
    observer_longitude: options.observerLongitude,
    azimuth_deg: options.azimuthDeg,
    elevation_deg: options.elevationDeg,
  };
  if (options.observerAltitudeM !== undefined) {
    data.observer_altitude_m = options.observerAltitudeM;
  }
  if (options.angularUncertaintyDeg !== undefined) {
    data.angular_uncertainty_deg = options.angularUncertaintyDeg;
  }
  if (options.estimatedRangeM !== undefined) {
    data.estimated_range_m = options.estimatedRangeM;
  }
  if (options.rangeUncertaintyM !== undefined) {
    data.range_uncertainty_m = options.rangeUncertaintyM;
  }
  return {
    observation_id: options.observationId,
    source_asset_id: options.sourceAssetId,
    ...(options.targetEntityId ? { target_entity_id: options.targetEntityId } : {}),
    observed_at: formatAtlasTime(options.observedAt),
    ...(options.arrivalAt ? { arrival_at: formatAtlasTime(options.arrivalAt) } : {}),
    version: options.version ?? 1,
    json: {
      latest_telemetry: {
        observed_at: formatAtlasTime(options.observedAt),
        kind: "line_of_bearing",
        data,
      },
    },
  };
}

export function adsbObservation(options: AdsbObservationOptions): RawObservation {
  return {
    observation_id: options.observationId,
    source_asset_id: "receiver-adsb-north",
    target_entity_id: options.targetEntityId,
    observed_at: formatAtlasTime(options.observedAt),
    ...(options.arrivalAt ? { arrival_at: formatAtlasTime(options.arrivalAt) } : {}),
    version: 1,
    json: {
      source: {
        type: "adsb",
        receiver_id: "receiver-adsb-north",
        latency_ms: options.latencyMs ?? 4000,
      },
      entity: {
        kind: "aircraft",
        icao24: options.icao24,
        callsign: options.callsign,
        registration: options.registration ?? options.callsign,
        aircraft_type: "C172",
      },
      latest_telemetry: {
        observed_at: formatAtlasTime(options.measuredAt),
        kind: "point",
        data: {
          latitude: options.latitude,
          longitude: options.longitude,
          altitude_m: options.altitudeM ?? 1280,
          ground_speed_mps: options.groundSpeedMps ?? 58,
          track_deg: options.trackDeg ?? 83,
          uncertainty_radius_m: options.uncertaintyRadiusM,
        },
      },
    },
  };
}

export function cameraObservation(options: CameraObservationOptions): RawObservation {
  return {
    observation_id: options.observationId,
    source_asset_id: options.cameraId ?? "camera-skywatch-01",
    observed_at: formatAtlasTime(options.observedAt),
    ...(options.arrivalAt ? { arrival_at: formatAtlasTime(options.arrivalAt) } : {}),
    version: 1,
    json: {
      source: {
        type: "camera",
        camera_id: options.cameraId ?? "camera-skywatch-01",
        latency_ms: 180,
      },
      classification: { kind: "aircraft", confidence: options.confidence ?? 0.85 },
      latest_telemetry: {
        observed_at: formatAtlasTime(options.measuredAt),
        kind: "line_of_bearing",
        data: {
          observer_latitude: options.observerLatitude,
          observer_longitude: options.observerLongitude,
          observer_altitude_m: options.observerAltitudeM ?? 18,
          azimuth_deg: options.azimuthDeg,
          elevation_deg: options.elevationDeg ?? 12.5,
          angular_uncertainty_deg: options.angularUncertaintyDeg ?? 1.8,
          estimated_range_m: options.estimatedRangeM,
          range_uncertainty_m: options.rangeUncertaintyM ?? options.estimatedRangeM * 0.35,
        },
      },
    },
  };
}

export function atUtc(hour: number, minute: number, second = 0): Date {
  return new Date(Date.UTC(2026, 0, 1, hour, minute, second));
}

export function addSeconds(date: Date, seconds: number): Date {
  return new Date(date.getTime() + seconds * 1000);
}

export function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}
