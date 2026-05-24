import { addSeconds, atUtc, adsbObservation, cameraObservation } from "../observation-builders.js";
import type { GeneratedCasePayload, GeneratorContext } from "./shared.js";
import { baseGeneratedManifest, round6 } from "./shared.js";

export function generateGapLength(ctx: GeneratorContext): GeneratedCasePayload {
  const gapSec = 8 + Math.floor(ctx.random() * 20);
  const t0 = atUtc(0, ctx.index * 2);
  const observations = [];
  for (let index = 0; index < 3; index++) {
    observations.push(adsbObservation({
      observationId: `obs-${ctx.name}-adsb-${String(index + 1).padStart(3, "0")}`,
      observedAt: addSeconds(t0, index * 4 + 4),
      measuredAt: addSeconds(t0, index * 4),
      targetEntityId: "aircraft-n123ab",
      icao24: "a1b2c3",
      callsign: "N123AB",
      latitude: round6(40.7182 + index * 0.0004),
      longitude: round6(-74.0128 + index * 0.0013),
      uncertaintyRadiusM: 420,
    }));
  }
  observations.push(cameraObservation({
    observationId: `obs-${ctx.name}-cam-before`,
    observedAt: addSeconds(t0, 1),
    measuredAt: addSeconds(t0, 1),
    azimuthDeg: 318,
    observerLatitude: 40.7128,
    observerLongitude: -74.006,
    estimatedRangeM: 1160,
  }));
  for (let sec = 4; sec < gapSec; sec += 4) {
    observations.push(adsbObservation({
      observationId: `obs-${ctx.name}-adsb-gap-${sec}`,
      observedAt: addSeconds(t0, sec + 4),
      measuredAt: addSeconds(t0, sec),
      targetEntityId: "aircraft-n123ab",
      icao24: "a1b2c3",
      callsign: "N123AB",
      latitude: round6(40.719 + sec * 0.0001),
      longitude: round6(-74.01 + sec * 0.0003),
      uncertaintyRadiusM: 420,
    }));
  }
  const afterGap = gapSec + 4;
  observations.push(adsbObservation({
    observationId: `obs-${ctx.name}-adsb-after`,
    observedAt: addSeconds(t0, afterGap + 4),
    measuredAt: addSeconds(t0, afterGap),
    targetEntityId: "aircraft-n123ab",
    icao24: "a1b2c3",
    callsign: "N123AB",
    latitude: 40.7202,
    longitude: -74.0062,
    uncertaintyRadiusM: 420,
  }));
  observations.push(cameraObservation({
    observationId: `obs-${ctx.name}-cam-after`,
    observedAt: addSeconds(t0, afterGap + 1),
    measuredAt: addSeconds(t0, afterGap + 1),
    azimuthDeg: 332,
    observerLatitude: 40.7128,
    observerLongitude: -74.006,
    estimatedRangeM: 1220,
  }));
  return {
    manifest: baseGeneratedManifest(ctx.family, ctx.seed, ctx.caseName, "gap-length", "Camera outage gap with sustained ADS-B.", ["gap", "adsb", "camera"]),
    observations,
    config: { family: ctx.family, seed: ctx.seed, case: ctx.caseName, version: 1, generator: "gap-length", gap_sec: gapSec },
    world: { family: ctx.family, seed: ctx.seed, gap_sec: gapSec },
    truth: { targets: [{ id: "aircraft-n123ab", latitude: 40.7202, longitude: -74.0062 }] },
    scoring: { metric: "gap-length", expected_track_count: 1, max_track_count: 1, must_remain_tracked_after_gap: true },
    acceptModel: "adsb-camera",
  };
}
