import type { CatalogScenario } from "./types.js";
import {
  adsbObservation,
  atUtc,
  addSeconds,
  bearingObservation,
  cameraObservation,
  pointObservation,
  type RawObservation,
} from "../observation-builders.js";

const OBSERVER_LAT = 40.7128;
const OBSERVER_LON = -74.006;

function longManifest(
  name: string,
  template: string,
  description: string,
  tags: string[],
  replay: { tick_ms: number; speed: number },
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
      truth: "truth.json",
      scoring: "scoring.json",
    },
    replay,
    tags: [...tags, "long-running"],
    ...extra,
  };
}

export function longRunningScenarios(): CatalogScenario[] {
  return [
    patrol30min(),
    mergeWindow(),
    parallelApproaches(),
    ghostAfterExit(),
    versionCorrectionStream(),
  ];
}

function patrol30min(): CatalogScenario {
  const t0 = atUtc(0, 0);
  const observations: RawObservation[] = [];
  const simSeconds = 30 * 60;
  const gapRanges = [{ start: 600, end: 900 }, { start: 1200, end: 1500 }];
  for (let sec = 0; sec <= simSeconds; sec += 120) {
    const index = sec / 120;
    observations.push(adsbObservation({
      observationId: `obs-patrol-adsb-${String(index + 1).padStart(3, "0")}`,
      observedAt: addSeconds(t0, sec + 4),
      measuredAt: addSeconds(t0, sec),
      targetEntityId: "aircraft-n123ab",
      icao24: "a1b2c3",
      callsign: "N123AB",
      latitude: 40.7182 + index * 0.0002,
      longitude: -74.0128 + index * 0.0008,
      uncertaintyRadiusM: 420,
    }));
  }
  for (let sec = 60; sec <= simSeconds; sec += 120) {
    const inGap = gapRanges.some((gap) => sec >= gap.start && sec < gap.end);
    if (inGap) {
      continue;
    }
    const index = sec / 60;
    observations.push(cameraObservation({
      observationId: `obs-patrol-cam-${String(index).padStart(3, "0")}`,
      observedAt: addSeconds(t0, sec),
      measuredAt: addSeconds(t0, sec),
      azimuthDeg: 318 + (index % 12) * 2,
      observerLatitude: OBSERVER_LAT,
      observerLongitude: OBSERVER_LON,
      estimatedRangeM: 1150 + (index % 5) * 20,
    }));
  }
  return {
    name: "patrol-30min",
    manifest: longManifest(
      "patrol-30min",
      "adsb-camera",
      "Compressed 30-minute patrol with ADS-B continuity and two camera outage windows.",
      ["adsb", "camera", "patrol", "gap"],
      { tick_ms: 30_000, speed: 0 },
      { model: "adsb-camera" },
    ),
    observations,
    scoring: {
      expected_track_count: 1,
      max_track_count: 1,
      min_track_count_at_end: 1,
      must_remain_tracked_after_gap: true,
      metric: "stream-continuity",
    },
    truth: {
      targets: [{ id: "aircraft-n123ab", latitude: 40.722, longitude: -73.998 }],
    },
    acceptModel: "adsb-camera",
  };
}

function mergeWindow(): CatalogScenario {
  const t0 = atUtc(0, 0);
  const targetLat = 40.714;
  const targetLon = -74.004;
  const observations = [
    bearingObservation({
      observationId: "obs-merge-west-001",
      sourceAssetId: "camera-west-01",
      targetEntityId: "track-candidate-a",
      observedAt: addSeconds(t0, 10),
      observerLatitude: OBSERVER_LAT,
      observerLongitude: -74.012,
      azimuthDeg: 78,
      elevationDeg: 10,
      estimatedRangeM: 1150,
      rangeUncertaintyM: 350,
    }),
    bearingObservation({
      observationId: "obs-merge-east-001",
      sourceAssetId: "camera-east-01",
      targetEntityId: "track-candidate-b",
      observedAt: addSeconds(t0, 12),
      observerLatitude: OBSERVER_LAT,
      observerLongitude: -73.998,
      azimuthDeg: 258,
      elevationDeg: 10,
      estimatedRangeM: 1180,
      rangeUncertaintyM: 360,
    }),
    bearingObservation({
      observationId: "obs-merge-west-002",
      sourceAssetId: "camera-west-01",
      targetEntityId: "track-candidate-a",
      observedAt: addSeconds(t0, 280),
      observerLatitude: OBSERVER_LAT,
      observerLongitude: -74.012,
      azimuthDeg: 80,
      elevationDeg: 10,
      estimatedRangeM: 1140,
      rangeUncertaintyM: 340,
    }),
    bearingObservation({
      observationId: "obs-merge-east-002",
      sourceAssetId: "camera-east-01",
      targetEntityId: "track-candidate-b",
      observedAt: addSeconds(t0, 282),
      observerLatitude: OBSERVER_LAT,
      observerLongitude: -73.998,
      azimuthDeg: 256,
      elevationDeg: 10,
      estimatedRangeM: 1170,
      rangeUncertaintyM: 350,
    }),
  ];
  return {
    name: "merge-window",
    manifest: longManifest(
      "merge-window",
      "bearing",
      "Dual-camera bearings with scoring windows for eventual track merge.",
      ["bearing", "merge-window"],
      { tick_ms: 1000, speed: 0 },
    ),
    observations,
    scoring: {
      expected_track_count: 0,
      max_track_count: 2,
      metric: "merge-window",
      fuse_after_sec: 270,
      fuse_by_sec: 360,
      bonus_fuse_before_sec: 300,
    },
    truth: {
      targets: [{ id: "target-alpha", latitude: targetLat, longitude: targetLon }],
    },
  };
}

function parallelApproaches(): CatalogScenario {
  const t0 = atUtc(0, 0);
  const observations: RawObservation[] = [];
  for (let index = 0; index < 8; index++) {
    const sec = index * 6;
    observations.push(adsbObservation({
      observationId: `obs-parallel-a-${String(index + 1).padStart(3, "0")}`,
      observedAt: addSeconds(t0, sec + 4),
      measuredAt: addSeconds(t0, sec),
      targetEntityId: "aircraft-n111aa",
      icao24: "aa1111",
      callsign: "N111AA",
      latitude: 40.72 + index * 0.0003,
      longitude: -74.01 + index * 0.0009,
      uncertaintyRadiusM: 380,
    }));
    observations.push(adsbObservation({
      observationId: `obs-parallel-b-${String(index + 1).padStart(3, "0")}`,
      observedAt: addSeconds(t0, sec + 5),
      measuredAt: addSeconds(t0, sec + 1),
      targetEntityId: "aircraft-n222bb",
      icao24: "bb2222",
      callsign: "N222BB",
      latitude: 40.7195 + index * 0.0003,
      longitude: -74.0095 + index * 0.0009,
      uncertaintyRadiusM: 380,
    }));
  }
  return {
    name: "parallel-approaches",
    manifest: longManifest(
      "parallel-approaches",
      "adsb-camera",
      "Two parallel aircraft separated by roughly 500 meters.",
      ["adsb", "multi-target", "parallel"],
      { tick_ms: 1000, speed: 0 },
      { model: "adsb-camera" },
    ),
    observations,
    scoring: { expected_track_count: 2, max_track_count: 2, min_track_count_at_end: 2 },
    truth: {
      targets: [
        { id: "aircraft-n111aa", latitude: 40.7224, longitude: -74.0028 },
        { id: "aircraft-n222bb", latitude: 40.7219, longitude: -74.0023 },
      ],
    },
    acceptModel: "adsb-camera",
  };
}

function ghostAfterExit(): CatalogScenario {
  const t0 = atUtc(0, 0);
  const observations: RawObservation[] = [];
  for (let index = 0; index < 6; index++) {
    observations.push(adsbObservation({
      observationId: `obs-ghost-adsb-${String(index + 1).padStart(3, "0")}`,
      observedAt: addSeconds(t0, index * 4 + 4),
      measuredAt: addSeconds(t0, index * 4),
      targetEntityId: "aircraft-n123ab",
      icao24: "a1b2c3",
      callsign: "N123AB",
      latitude: 40.7182 + index * 0.0006,
      longitude: -74.0128 + index * 0.002,
      uncertaintyRadiusM: 420,
    }));
  }
  observations.push(pointObservation({
    observationId: "obs-ghost-stale-001",
    sourceAssetId: "sensor-stale",
    targetEntityId: "aircraft-n123ab",
    observedAt: addSeconds(t0, 40),
    arrivalAt: addSeconds(t0, 42),
    latitude: 40.718,
    longitude: -74.012,
    uncertaintyRadiusM: 80,
  }));
  return {
    name: "ghost-after-exit",
    manifest: longManifest(
      "ghost-after-exit",
      "adsb-camera",
      "Track ends then a stale point sighting arrives for the same identity.",
      ["adsb", "ghost", "stale"],
      { tick_ms: 1000, speed: 0 },
      { model: "adsb-camera" },
    ),
    observations,
    scoring: { expected_track_count: 1, max_track_count: 2 },
    acceptModel: "adsb-camera",
  };
}

function versionCorrectionStream(): CatalogScenario {
  const t0 = atUtc(0, 0);
  return {
    name: "version-correction-stream",
    manifest: longManifest(
      "version-correction-stream",
      "point",
      "Corrected point observation reissued under the same observation_id.",
      ["point", "version", "correction"],
      { tick_ms: 1000, speed: 0 },
    ),
    observations: [
      pointObservation({
        observationId: "obs-correction-001",
        sourceAssetId: "sensor-alpha",
        targetEntityId: "target-alpha",
        observedAt: t0,
        version: 1,
        latitude: 40.713,
        longitude: -74.006,
        uncertaintyRadiusM: 40,
      }),
      pointObservation({
        observationId: "obs-correction-001",
        sourceAssetId: "sensor-alpha",
        targetEntityId: "target-alpha",
        observedAt: addSeconds(t0, 4),
        version: 2,
        latitude: 40.714,
        longitude: -74.004,
        uncertaintyRadiusM: 18,
      }),
    ],
    scoring: { expected_track_count: 1, max_track_count: 1 },
    truth: {
      targets: [{ id: "target-alpha", latitude: 40.714, longitude: -74.004 }],
    },
  };
}
