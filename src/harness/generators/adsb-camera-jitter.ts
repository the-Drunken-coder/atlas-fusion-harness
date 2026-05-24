import { addSeconds, atUtc, adsbObservation, cameraObservation } from "../observation-builders.js";
import type { GeneratedCasePayload, GeneratorContext } from "./shared.js";
import { baseGeneratedManifest, round6, signedJitter } from "./shared.js";

export function generateAdsbCameraJitter(ctx: GeneratorContext): GeneratedCasePayload {
  const baseLat = 40.7182 + signedJitter(ctx.random, 0.003);
  const baseLon = -74.0128 + signedJitter(ctx.random, 0.004);
  const adsbRadius = 350 + Math.floor(ctx.random() * 150);
  const angularNoise = 1 + ctx.random() * 2;
  const t0 = atUtc(0, ctx.index * 3);
  const observations = [];
  for (let index = 0; index < 3; index++) {
    const sec = index * 4;
    observations.push(adsbObservation({
      observationId: `obs-${ctx.name}-adsb-${String(index + 1).padStart(3, "0")}`,
      observedAt: addSeconds(t0, sec + 4),
      measuredAt: addSeconds(t0, sec),
      targetEntityId: "aircraft-n123ab",
      icao24: "a1b2c3",
      callsign: "N123AB",
      latitude: round6(baseLat + index * 0.0004),
      longitude: round6(baseLon + index * 0.0013),
      uncertaintyRadiusM: adsbRadius,
    }));
    observations.push(cameraObservation({
      observationId: `obs-${ctx.name}-cam-${String(index + 1).padStart(3, "0")}`,
      observedAt: addSeconds(t0, sec + 1),
      measuredAt: addSeconds(t0, sec + 1),
      azimuthDeg: round6(318 + index * 6 + signedJitter(ctx.random, angularNoise)),
      observerLatitude: 40.7128,
      observerLongitude: -74.006,
      estimatedRangeM: round6(1150 + ctx.random() * 120),
      angularUncertaintyDeg: round6(angularNoise),
    }));
  }
  return {
    manifest: baseGeneratedManifest(ctx.family, ctx.seed, ctx.caseName, "adsb-camera-jitter", "ADS-B and camera jittered association sample.", ["adsb", "camera", "jitter"]),
    observations,
    config: { family: ctx.family, seed: ctx.seed, case: ctx.caseName, version: 1, generator: "adsb-camera-jitter" },
    world: { family: ctx.family, seed: ctx.seed, sensors: [{ type: "adsb" }, { type: "camera" }], targets: [{ id: "aircraft-n123ab" }] },
    truth: { targets: [{ id: "aircraft-n123ab", latitude: round6(baseLat + 0.0008), longitude: round6(baseLon + 0.0026) }] },
    scoring: { metric: "adsb-camera-jitter", expected_track_count: 1, max_track_count: 1, min_track_count_at_end: 1 },
    acceptModel: "adsb-camera",
  };
}
