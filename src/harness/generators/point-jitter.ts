import { pointObservation } from "../observation-builders.js";
import type { GeneratedCasePayload, GeneratorContext } from "./shared.js";
import { baseGeneratedManifest, round6, signedJitter } from "./shared.js";

export function generatePointJitter(ctx: GeneratorContext): GeneratedCasePayload {
  const baseLat = 40.7128 + signedJitter(ctx.random, 0.02);
  const baseLon = -74.006 + signedJitter(ctx.random, 0.02);
  const observedAt = new Date(Date.UTC(2026, 0, 1, 0, ctx.index, 0));
  const observation = pointObservation({
    observationId: `obs-${ctx.name}-001`,
    sourceAssetId: `sensor-${ctx.caseName}`,
    targetEntityId: `target-${ctx.caseName}`,
    observedAt,
    latitude: round6(baseLat),
    longitude: round6(baseLon),
    uncertaintyRadiusM: 10 + Math.floor(ctx.random() * 40),
  });
  return {
    manifest: baseGeneratedManifest(ctx.family, ctx.seed, ctx.caseName, "point-jitter", "Deterministic point-sighting jitter sample.", ["point", "jitter"]),
    observations: [observation],
    config: { family: ctx.family, seed: ctx.seed, case: ctx.caseName, version: 1, generator: "point-jitter" },
    world: {
      family: ctx.family,
      seed: ctx.seed,
      case: ctx.caseName,
      sensors: [{ id: `sensor-${ctx.caseName}`, type: "point", noise: "jitter" }],
      targets: [{ id: `target-${ctx.caseName}`, kind: "generic" }],
    },
    truth: {
      targets: [{
        id: `target-${ctx.caseName}`,
        observed_at: observation.observed_at,
        latitude: round6(baseLat),
        longitude: round6(baseLon),
      }],
    },
    scoring: { metric: "reference-summary", expected_track_count: 1 },
    acceptModel: "reference",
  };
}
