import { addSeconds, atUtc, pointObservation } from "../observation-builders.js";
import type { GeneratedCasePayload, GeneratorContext } from "./shared.js";
import { baseGeneratedManifest, round6, signedJitter } from "./shared.js";

export function generatePointMotion(ctx: GeneratorContext): GeneratedCasePayload {
  const startLat = 40.7128 + signedJitter(ctx.random, 0.01);
  const startLon = -74.006 + signedJitter(ctx.random, 0.01);
  const speedMps = 12 + ctx.random() * 8;
  const headingDeg = 45 + ctx.random() * 90;
  const headingRad = headingDeg * Math.PI / 180;
  const durationSec = 30 + Math.floor(ctx.random() * 60);
  const stepSec = 5;
  const t0 = atUtc(0, ctx.index * 2);
  const observations = [];
  for (let sec = 0; sec <= durationSec; sec += stepSec) {
    const dist = speedMps * sec;
    const dLat = (dist * Math.cos(headingRad)) / 111_320;
    const dLon = (dist * Math.sin(headingRad)) / (111_320 * Math.cos(startLat * Math.PI / 180));
    observations.push(pointObservation({
      observationId: `obs-${ctx.name}-motion-${String(sec).padStart(3, "0")}`,
      sourceAssetId: `sensor-${ctx.caseName}`,
      targetEntityId: `target-${ctx.caseName}`,
      observedAt: addSeconds(t0, sec),
      latitude: round6(startLat + dLat),
      longitude: round6(startLon + dLon),
      uncertaintyRadiusM: 15 + Math.floor(ctx.random() * 25),
    }));
  }
  const last = observations[observations.length - 1];
  const lastData = last.json.latest_telemetry as { data: { latitude: number; longitude: number } };
  return {
    manifest: baseGeneratedManifest(ctx.family, ctx.seed, ctx.caseName, "point-motion", "Constant-velocity point track over simulated time.", ["point", "motion"]),
    observations,
    config: { family: ctx.family, seed: ctx.seed, case: ctx.caseName, version: 1, generator: "point-motion", duration_sec: durationSec },
    world: {
      family: ctx.family,
      seed: ctx.seed,
      motion: { speed_mps: round6(speedMps), heading_deg: round6(headingDeg) },
      sensors: [{ id: `sensor-${ctx.caseName}`, type: "point" }],
      targets: [{ id: `target-${ctx.caseName}`, kind: "generic" }],
    },
    truth: {
      targets: [{
        id: `target-${ctx.caseName}`,
        observed_at: last.observed_at,
        latitude: lastData.data.latitude,
        longitude: lastData.data.longitude,
      }],
    },
    scoring: { metric: "point-motion", expected_track_count: observations.length },
    acceptModel: "reference",
  };
}
