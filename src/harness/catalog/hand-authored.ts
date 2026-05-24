import type { CatalogScenario } from "./types.js";
import {
  adsbObservation,
  atUtc,
  addSeconds,
  bearingObservation,
  cameraObservation,
  pointObservation,
} from "../observation-builders.js";

const TARGET_LAT = 40.714;
const TARGET_LON = -74.004;
const OBSERVER_LAT = 40.7128;
const OBSERVER_LON = -74.006;

function handManifest(
  name: string,
  template: string,
  description: string,
  tags: string[],
  extra: Partial<import("../authoring.js").ScenarioManifest> = {},
): import("../authoring.js").ScenarioManifest {
  return {
    name,
    kind: "hand-authored",
    template,
    description,
    artifacts: {
      observations: "observations.ndjson",
      expected_summary: "expected/summary.json",
      expected_stream: "expected/stream.json",
      ...(extra.artifacts || {}),
    },
    replay: { tick_ms: 1000, speed: 0 },
    tags,
    ...extra,
  };
}

export function handAuthoredScenarios(): CatalogScenario[] {
  return [
    bearingOnly(),
    bearingTriangulation(),
    pointDuplicate(),
    pointSplitIdentity(),
    adsbOnly(),
    cameraOnlyDark(),
    adsbLateArrival(),
    adsbIdentityHandoff(),
    twoAircraftCrossing(),
    coastingAfterDropout(),
    mixedPointBearingLinked(),
  ];
}

function bearingOnly(): CatalogScenario {
  const t0 = atUtc(0, 0);
  return {
    name: "bearing-only",
    manifest: handManifest("bearing-only", "bearing", "Repeated line-of-bearing sightings without a point fix.", ["bearing", "bearing-only"]),
    observations: [0, 4, 8].map((sec, index) => bearingObservation({
      observationId: `obs-bearing-only-${String(index + 1).padStart(3, "0")}`,
      sourceAssetId: "camera-skywatch-01",
      observedAt: addSeconds(t0, sec),
      observerLatitude: OBSERVER_LAT,
      observerLongitude: OBSERVER_LON,
      azimuthDeg: 42 + index * 2,
      elevationDeg: 8.5,
      estimatedRangeM: 1200,
      rangeUncertaintyM: 400,
    })),
    scoring: { expected_track_count: 0, max_track_count: 0 },
  };
}

function bearingTriangulation(): CatalogScenario {
  const t0 = atUtc(0, 2);
  return {
    name: "bearing-triangulation",
    manifest: handManifest(
      "bearing-triangulation",
      "bearing",
      "Two cameras triangulate the same target with crossing bearings.",
      ["bearing", "multi-camera", "triangulation"],
    ),
    observations: [
      cameraObservation({
        observationId: "obs-tri-west-001",
        observedAt: t0,
        measuredAt: t0,
        cameraId: "camera-west-01",
        observerLatitude: OBSERVER_LAT,
        observerLongitude: -74.012,
        azimuthDeg: 78,
        elevationDeg: 10,
        estimatedRangeM: 1150,
        rangeUncertaintyM: 350,
      }),
      cameraObservation({
        observationId: "obs-tri-east-001",
        observedAt: addSeconds(t0, 2),
        measuredAt: addSeconds(t0, 2),
        cameraId: "camera-east-01",
        observerLatitude: OBSERVER_LAT,
        observerLongitude: -73.998,
        azimuthDeg: 258,
        elevationDeg: 10,
        estimatedRangeM: 1180,
        rangeUncertaintyM: 360,
      }),
    ],
    scoring: { expected_track_count: 0, max_track_count: 0 },
    truth: {
      targets: [{ id: "target-alpha", latitude: TARGET_LAT, longitude: TARGET_LON }],
    },
  };
}

function pointDuplicate(): CatalogScenario {
  const t0 = atUtc(0, 10);
  return {
    name: "point-duplicate",
    manifest: handManifest("point-duplicate", "point", "Two point updates for the same target entity.", ["point", "duplicate"]),
    observations: [0, 2].map((sec, index) => pointObservation({
      observationId: `obs-point-dup-${String(index + 1).padStart(3, "0")}`,
      sourceAssetId: "sensor-alpha",
      targetEntityId: "target-alpha",
      observedAt: addSeconds(t0, sec),
      latitude: TARGET_LAT + index * 0.0001,
      longitude: TARGET_LON + index * 0.0001,
      uncertaintyRadiusM: 20,
    })),
    scoring: { expected_track_count: 2, max_track_count: 2 },
  };
}

function pointSplitIdentity(): CatalogScenario {
  const t0 = atUtc(0, 12);
  return {
    name: "point-split-identity",
    manifest: handManifest("point-split-identity", "point", "Same location reported under two target identities.", ["point", "identity"]),
    observations: [
      pointObservation({
        observationId: "obs-split-a-001",
        sourceAssetId: "sensor-alpha",
        targetEntityId: "target-alpha",
        observedAt: t0,
        latitude: TARGET_LAT,
        longitude: TARGET_LON,
        uncertaintyRadiusM: 18,
      }),
      pointObservation({
        observationId: "obs-split-b-001",
        sourceAssetId: "sensor-bravo",
        targetEntityId: "target-bravo",
        observedAt: addSeconds(t0, 1),
        latitude: TARGET_LAT + 0.00005,
        longitude: TARGET_LON + 0.00005,
        uncertaintyRadiusM: 22,
      }),
    ],
    scoring: { expected_track_count: 2, max_track_count: 2 },
  };
}

function adsbOnly(): CatalogScenario {
  const t0 = atUtc(0, 0);
  const observations = [0, 4, 8, 12].map((sec, index) => adsbObservation({
    observationId: `obs-adsb-only-${String(index + 1).padStart(3, "0")}`,
    observedAt: addSeconds(t0, sec + 4),
    measuredAt: addSeconds(t0, sec),
    targetEntityId: "aircraft-n123ab",
    icao24: "a1b2c3",
    callsign: "N123AB",
    latitude: 40.7182 + index * 0.0004,
    longitude: -74.0128 + index * 0.0013,
    altitudeM: 1280 + index * 8,
    uncertaintyRadiusM: 420,
  }));
  return {
    name: "adsb-only",
    manifest: handManifest("adsb-only", "adsb-camera", "ADS-B track without camera bearings.", ["adsb", "adsb-only"], { model: "adsb-camera" }),
    observations,
    scoring: { expected_track_count: 1, max_track_count: 1, min_track_count_at_end: 1, must_remain_tracked_after_gap: true },
    acceptModel: "adsb-camera",
  };
}

function cameraOnlyDark(): CatalogScenario {
  const t0 = atUtc(0, 0);
  const observations = [0, 2, 4, 6].map((sec, index) => cameraObservation({
    observationId: `obs-camera-dark-${String(index + 1).padStart(3, "0")}`,
    observedAt: addSeconds(t0, sec),
    measuredAt: addSeconds(t0, sec),
    observerLatitude: OBSERVER_LAT,
    observerLongitude: OBSERVER_LON,
    azimuthDeg: 318 + index * 4,
    elevationDeg: 12.5,
    estimatedRangeM: 1150 + index * 30,
  }));
  return {
    name: "camera-only-dark",
    manifest: handManifest("camera-only-dark", "adsb-camera", "Camera bearings with no ADS-B identity.", ["camera", "camera-only"], { model: "adsb-camera" }),
    observations,
    scoring: { expected_track_count: 0, max_track_count: 0 },
    acceptModel: "adsb-camera",
  };
}

function adsbLateArrival(): CatalogScenario {
  const t0 = atUtc(0, 0);
  return {
    name: "adsb-late-arrival",
    manifest: handManifest("adsb-late-arrival", "adsb-camera", "ADS-B measurements arrive late via arrival_at.", ["adsb", "latency", "stream"], { model: "adsb-camera" }),
    observations: [
      cameraObservation({
        observationId: "obs-late-cam-001",
        observedAt: addSeconds(t0, 2),
        measuredAt: addSeconds(t0, 2),
        azimuthDeg: 318,
        observerLatitude: OBSERVER_LAT,
        observerLongitude: OBSERVER_LON,
        estimatedRangeM: 1160,
      }),
      adsbObservation({
        observationId: "obs-late-adsb-001",
        observedAt: addSeconds(t0, 20),
        measuredAt: addSeconds(t0, 0),
        arrivalAt: addSeconds(t0, 2),
        targetEntityId: "aircraft-n123ab",
        icao24: "a1b2c3",
        callsign: "N123AB",
        latitude: 40.7182,
        longitude: -74.0128,
        uncertaintyRadiusM: 420,
      }),
      adsbObservation({
        observationId: "obs-late-adsb-002",
        observedAt: addSeconds(t0, 24),
        measuredAt: addSeconds(t0, 4),
        arrivalAt: addSeconds(t0, 6),
        targetEntityId: "aircraft-n123ab",
        icao24: "a1b2c3",
        callsign: "N123AB",
        latitude: 40.7186,
        longitude: -74.0115,
        uncertaintyRadiusM: 420,
      }),
    ],
    scoring: { expected_track_count: 1, max_track_count: 1, min_track_count_at_end: 1, must_remain_tracked_after_gap: true },
    acceptModel: "adsb-camera",
  };
}

function adsbIdentityHandoff(): CatalogScenario {
  const t0 = atUtc(0, 0);
  return {
    name: "adsb-identity-handoff",
    manifest: handManifest(
      "adsb-identity-handoff",
      "adsb-camera",
      "Callsign-stable aircraft with corrected ICAO24 metadata mid-stream.",
      ["adsb", "identity"],
      { model: "adsb-camera" },
    ),
    observations: [
      adsbObservation({
        observationId: "obs-handoff-001",
        observedAt: addSeconds(t0, 4),
        measuredAt: t0,
        targetEntityId: "aircraft-n123ab",
        icao24: "a1b2c3",
        callsign: "N123AB",
        latitude: 40.7182,
        longitude: -74.0128,
        uncertaintyRadiusM: 420,
      }),
      adsbObservation({
        observationId: "obs-handoff-002",
        observedAt: addSeconds(t0, 12),
        measuredAt: addSeconds(t0, 8),
        targetEntityId: "aircraft-n123ab-corrected",
        icao24: "d4e5f6",
        callsign: "N123AB",
        latitude: 40.7188,
        longitude: -74.0105,
        uncertaintyRadiusM: 410,
      }),
      cameraObservation({
        observationId: "obs-handoff-cam-001",
        observedAt: addSeconds(t0, 10),
        measuredAt: addSeconds(t0, 10),
        azimuthDeg: 320,
        observerLatitude: OBSERVER_LAT,
        observerLongitude: OBSERVER_LON,
        estimatedRangeM: 1180,
      }),
    ],
    scoring: { expected_track_count: 2, max_track_count: 2, min_track_count_at_end: 1 },
    acceptModel: "adsb-camera",
  };
}

function twoAircraftCrossing(): CatalogScenario {
  const t0 = atUtc(0, 0);
  const observations: ReturnType<typeof adsbObservation>[] = [];
  for (let index = 0; index < 4; index++) {
    const sec = index * 4;
    observations.push(adsbObservation({
      observationId: `obs-cross-a-${String(index + 1).padStart(3, "0")}`,
      observedAt: addSeconds(t0, sec + 4),
      measuredAt: addSeconds(t0, sec),
      targetEntityId: "aircraft-n111aa",
      icao24: "aa1111",
      callsign: "N111AA",
      latitude: 40.718 + index * 0.0005,
      longitude: -74.012 + index * 0.001,
      uncertaintyRadiusM: 400,
    }));
    observations.push(adsbObservation({
      observationId: `obs-cross-b-${String(index + 1).padStart(3, "0")}`,
      observedAt: addSeconds(t0, sec + 5),
      measuredAt: addSeconds(t0, sec + 1),
      targetEntityId: "aircraft-n222bb",
      icao24: "bb2222",
      callsign: "N222BB",
      latitude: 40.7175 + index * 0.0005,
      longitude: -74.011 + index * 0.001,
      uncertaintyRadiusM: 400,
    }));
  }
  observations.push(cameraObservation({
    observationId: "obs-cross-cam-001",
    observedAt: addSeconds(t0, 8),
    measuredAt: addSeconds(t0, 8),
    azimuthDeg: 315,
    observerLatitude: OBSERVER_LAT,
    observerLongitude: OBSERVER_LON,
    estimatedRangeM: 1200,
  }));
  return {
    name: "two-aircraft-crossing",
    manifest: handManifest("two-aircraft-crossing", "adsb-camera", "Two aircraft with a shared ambiguous camera bearing.", ["adsb", "multi-target"], { model: "adsb-camera" }),
    observations,
    scoring: { expected_track_count: 2, max_track_count: 2, min_track_count_at_end: 2 },
    acceptModel: "adsb-camera",
  };
}

function coastingAfterDropout(): CatalogScenario {
  const t0 = atUtc(0, 0);
  const observations = [];
  for (let index = 0; index < 5; index++) {
    observations.push(adsbObservation({
      observationId: `obs-coast-adsb-${String(index + 1).padStart(3, "0")}`,
      observedAt: addSeconds(t0, index * 4 + 4),
      measuredAt: addSeconds(t0, index * 4),
      targetEntityId: "aircraft-n123ab",
      icao24: "a1b2c3",
      callsign: "N123AB",
      latitude: 40.7182 + index * 0.0004,
      longitude: -74.0128 + index * 0.0013,
      uncertaintyRadiusM: 420,
    }));
  }
  for (let index = 0; index < 4; index++) {
    observations.push(cameraObservation({
      observationId: `obs-coast-cam-${String(index + 1).padStart(3, "0")}`,
      observedAt: addSeconds(t0, 22 + index * 4),
      measuredAt: addSeconds(t0, 22 + index * 4),
      azimuthDeg: 325 + index * 3,
      observerLatitude: OBSERVER_LAT,
      observerLongitude: OBSERVER_LON,
      estimatedRangeM: 1200 + index * 25,
    }));
  }
  return {
    name: "coasting-after-dropout",
    manifest: handManifest("coasting-after-dropout", "adsb-camera", "ADS-B ends while camera bearings continue.", ["adsb", "camera", "gap", "coast"], { model: "adsb-camera" }),
    observations,
    scoring: { expected_track_count: 1, max_track_count: 1, min_track_count_at_end: 1, must_remain_tracked_after_gap: true },
    acceptModel: "adsb-camera",
  };
}

function mixedPointBearingLinked(): CatalogScenario {
  const t0 = atUtc(0, 6);
  return {
    name: "mixed-point-bearing-linked",
    manifest: handManifest(
      "mixed-point-bearing-linked",
      "bearing",
      "Bearing and point sightings sharing target_entity_id.",
      ["bearing", "point", "linked"],
    ),
    observations: [
      bearingObservation({
        observationId: "obs-linked-bearing-001",
        sourceAssetId: "camera-skywatch-01",
        targetEntityId: "target-alpha",
        observedAt: t0,
        observerLatitude: OBSERVER_LAT,
        observerLongitude: OBSERVER_LON,
        azimuthDeg: 42.1,
        elevationDeg: 8.5,
        estimatedRangeM: 1180,
      }),
      pointObservation({
        observationId: "obs-linked-point-001",
        sourceAssetId: "sensor-alpha",
        targetEntityId: "target-alpha",
        observedAt: addSeconds(t0, 2),
        latitude: TARGET_LAT,
        longitude: TARGET_LON,
        uncertaintyRadiusM: 18,
      }),
    ],
    scoring: { expected_track_count: 1, max_track_count: 2 },
  };
}
