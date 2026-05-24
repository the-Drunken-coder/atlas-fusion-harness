import { addSeconds, atUtc, pointObservation } from "../observation-builders.js";
import type { GeneratedCasePayload, GeneratorContext } from "./shared.js";
import { baseGeneratedManifest, round6, signedJitter } from "./shared.js";

export function generateClutterPoints(ctx: GeneratorContext): GeneratedCasePayload {
  const truthLat = 40.714 + signedJitter(ctx.random, 0.004);
  const truthLon = -74.004 + signedJitter(ctx.random, 0.004);
  const clutterCount = 1 + Math.floor(ctx.random() * 3);
  const t0 = atUtc(0, ctx.index);
  const observations = [
    pointObservation({
      observationId: `obs-${ctx.name}-truth-001`,
      sourceAssetId: `sensor-${ctx.caseName}`,
      targetEntityId: `target-${ctx.caseName}`,
      observedAt: t0,
      latitude: round6(truthLat),
      longitude: round6(truthLon),
      uncertaintyRadiusM: 18,
    }),
  ];
  for (let index = 0; index < clutterCount; index++) {
    observations.push(pointObservation({
      observationId: `obs-${ctx.name}-clutter-${String(index + 1).padStart(3, "0")}`,
      sourceAssetId: `clutter-${ctx.caseName}-${index}`,
      targetEntityId: `clutter-${index}`,
      observedAt: addSeconds(t0, 2 + index * 2),
      latitude: round6(truthLat + signedJitter(ctx.random, 0.01)),
      longitude: round6(truthLon + signedJitter(ctx.random, 0.01)),
      uncertaintyRadiusM: 30 + Math.floor(ctx.random() * 40),
    }));
  }
  return {
    manifest: baseGeneratedManifest(ctx.family, ctx.seed, ctx.caseName, "clutter-points", "Truth target plus seeded false point clutter.", ["point", "clutter", "false-positive"]),
    observations,
    config: { family: ctx.family, seed: ctx.seed, case: ctx.caseName, version: 1, generator: "clutter-points", clutter_count: clutterCount },
    world: { family: ctx.family, seed: ctx.seed, clutter_count: clutterCount },
    truth: { targets: [{ id: `target-${ctx.caseName}`, latitude: round6(truthLat), longitude: round6(truthLon) }] },
    scoring: { metric: "clutter-points", expected_track_count: observations.length, max_track_count: observations.length },
    acceptModel: "reference",
  };
}
