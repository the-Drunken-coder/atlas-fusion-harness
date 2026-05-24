import { addSeconds, atUtc, cameraObservation } from "../observation-builders.js";
import type { GeneratedCasePayload, GeneratorContext } from "./shared.js";
import { baseGeneratedManifest, round6, signedJitter } from "./shared.js";

export function generateBearingNoise(ctx: GeneratorContext): GeneratedCasePayload {
  const targetLat = 40.714 + signedJitter(ctx.random, 0.005);
  const targetLon = -74.004 + signedJitter(ctx.random, 0.005);
  const angularNoise = 0.5 + ctx.random() * 3;
  const rangeM = 1100 + ctx.random() * 400;
  const t0 = atUtc(0, ctx.index);
  const observations = [0, 4, 8].map((sec, index) => cameraObservation({
    observationId: `obs-${ctx.name}-bearing-${String(index + 1).padStart(3, "0")}`,
    observedAt: addSeconds(t0, sec),
    measuredAt: addSeconds(t0, sec),
    observerLatitude: 40.7128,
    observerLongitude: -74.006,
    azimuthDeg: round6(318 + signedJitter(ctx.random, angularNoise)),
    elevationDeg: 12.5,
    angularUncertaintyDeg: round6(angularNoise),
    estimatedRangeM: round6(rangeM),
    rangeUncertaintyM: round6(rangeM * (0.2 + ctx.random() * 0.2)),
  }));
  return {
    manifest: baseGeneratedManifest(ctx.family, ctx.seed, ctx.caseName, "bearing-noise", "Camera bearing noise sweep from a seeded target.", ["bearing", "noise"]),
    observations,
    config: { family: ctx.family, seed: ctx.seed, case: ctx.caseName, version: 1, generator: "bearing-noise", angular_noise_deg: round6(angularNoise) },
    world: { family: ctx.family, seed: ctx.seed, sensors: [{ id: "camera-skywatch-01", type: "camera" }], targets: [{ id: `target-${ctx.caseName}` }] },
    truth: { targets: [{ id: `target-${ctx.caseName}`, latitude: round6(targetLat), longitude: round6(targetLon) }] },
    scoring: { metric: "bearing-noise", expected_track_count: 0, max_track_count: 0 },
    acceptModel: "adsb-camera",
  };
}
