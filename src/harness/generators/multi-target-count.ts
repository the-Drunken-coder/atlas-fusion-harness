import { addSeconds, atUtc, adsbObservation } from "../observation-builders.js";
import type { GeneratedCasePayload, GeneratorContext } from "./shared.js";
import { baseGeneratedManifest, round6, signedJitter } from "./shared.js";

export function generateMultiTargetCount(ctx: GeneratorContext): GeneratedCasePayload {
  const targetCount = 2 + Math.floor(ctx.random() * 2);
  const t0 = atUtc(0, ctx.index);
  const observations = [];
  for (let target = 0; target < targetCount; target++) {
    const icao = `aa${String(target + 1).padStart(2, "0")}${String(ctx.index + 1).padStart(2, "0")}`;
    const callsign = `N${100 + target}${ctx.index}`;
    const baseLat = 40.718 + target * 0.001 + signedJitter(ctx.random, 0.002);
    const baseLon = -74.012 + target * 0.002 + signedJitter(ctx.random, 0.002);
    for (let step = 0; step < 3; step++) {
      observations.push(adsbObservation({
        observationId: `obs-${ctx.name}-t${target}-s${step}`,
        observedAt: addSeconds(t0, step * 4 + target + 4),
        measuredAt: addSeconds(t0, step * 4 + target),
        targetEntityId: `aircraft-${icao}`,
        icao24: icao,
        callsign,
        latitude: round6(baseLat + step * 0.0004),
        longitude: round6(baseLon + step * 0.001),
        uncertaintyRadiusM: 400,
      }));
    }
  }
  return {
    manifest: baseGeneratedManifest(ctx.family, ctx.seed, ctx.caseName, "multi-target-count", "Multiple ADS-B targets from a seeded count.", ["adsb", "multi-target"]),
    observations,
    config: { family: ctx.family, seed: ctx.seed, case: ctx.caseName, version: 1, generator: "multi-target-count", target_count: targetCount },
    world: { family: ctx.family, seed: ctx.seed, target_count: targetCount },
    truth: {
      targets: Array.from({ length: targetCount }, (_, target) => ({
        id: `aircraft-aa${String(target + 1).padStart(2, "0")}${String(ctx.index + 1).padStart(2, "0")}`,
        latitude: round6(40.718 + target * 0.001 + 0.0008),
        longitude: round6(-74.012 + target * 0.002 + 0.002),
      })),
    },
    scoring: { metric: "multi-target-count", expected_track_count: targetCount, max_track_count: targetCount, min_track_count_at_end: targetCount },
    acceptModel: "adsb-camera",
  };
}
