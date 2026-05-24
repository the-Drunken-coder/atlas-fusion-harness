import { addSeconds, atUtc, pointObservation } from "../observation-builders.js";
import type { GeneratedCasePayload, GeneratorContext } from "./shared.js";
import { baseGeneratedManifest, round6, signedJitter } from "./shared.js";

export function generateOcclusionBursts(ctx: GeneratorContext): GeneratedCasePayload {
  const baseLat = 40.7135 + signedJitter(ctx.random, 0.008);
  const baseLon = -74.0055 + signedJitter(ctx.random, 0.008);
  const burstSec = 4;
  const gapSec = 6 + Math.floor(ctx.random() * 6);
  const t0 = atUtc(0, ctx.index);
  const observations = [];
  let sec = 0;
  for (let burst = 0; burst < 3; burst++) {
    for (let step = 0; step < 2; step++) {
      observations.push(pointObservation({
        observationId: `obs-${ctx.name}-b${burst}-s${step}`,
        sourceAssetId: `sensor-${ctx.caseName}`,
        targetEntityId: `target-${ctx.caseName}`,
        observedAt: addSeconds(t0, sec),
        latitude: round6(baseLat + burst * 0.0002 + step * 0.0001),
        longitude: round6(baseLon + burst * 0.0002 + step * 0.0001),
        uncertaintyRadiusM: 20,
      }));
      sec += burstSec;
    }
    sec += gapSec;
  }
  return {
    manifest: baseGeneratedManifest(ctx.family, ctx.seed, ctx.caseName, "occlusion-bursts", "Point sightings in bursts separated by occlusion gaps.", ["point", "occlusion", "gap"]),
    observations,
    config: { family: ctx.family, seed: ctx.seed, case: ctx.caseName, version: 1, generator: "occlusion-bursts", gap_sec: gapSec },
    world: { family: ctx.family, seed: ctx.seed, gap_sec: gapSec, sensors: [{ type: "point" }] },
    truth: { targets: [{ id: `target-${ctx.caseName}`, latitude: round6(baseLat + 0.0004), longitude: round6(baseLon + 0.0004) }] },
    scoring: { metric: "occlusion-bursts", expected_track_count: observations.length, max_track_count: observations.length },
    acceptModel: "reference",
  };
}
