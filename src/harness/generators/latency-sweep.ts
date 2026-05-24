import { addSeconds, atUtc, adsbObservation, cameraObservation } from "../observation-builders.js";
import type { GeneratedCasePayload, GeneratorContext } from "./shared.js";
import { baseGeneratedManifest, round6 } from "./shared.js";

export function generateLatencySweep(ctx: GeneratorContext): GeneratedCasePayload {
  const latencySec = 2 + Math.floor(ctx.random() * 12);
  const t0 = atUtc(0, ctx.index);
  const measured = addSeconds(t0, 0);
  const arrival = addSeconds(t0, latencySec);
  const observations = [
    cameraObservation({
      observationId: `obs-${ctx.name}-cam-001`,
      observedAt: addSeconds(t0, 1),
      measuredAt: addSeconds(t0, 1),
      azimuthDeg: 318,
      observerLatitude: 40.7128,
      observerLongitude: -74.006,
      estimatedRangeM: 1160,
    }),
    adsbObservation({
      observationId: `obs-${ctx.name}-adsb-001`,
      observedAt: addSeconds(arrival, 4),
      measuredAt: measured,
      arrivalAt: arrival,
      targetEntityId: "aircraft-n123ab",
      icao24: "a1b2c3",
      callsign: "N123AB",
      latitude: 40.7182,
      longitude: -74.0128,
      uncertaintyRadiusM: 420,
    }),
    adsbObservation({
      observationId: `obs-${ctx.name}-adsb-002`,
      observedAt: addSeconds(arrival, 8),
      measuredAt: addSeconds(t0, 4),
      arrivalAt: addSeconds(arrival, 2),
      targetEntityId: "aircraft-n123ab",
      icao24: "a1b2c3",
      callsign: "N123AB",
      latitude: 40.7186,
      longitude: -74.0115,
      uncertaintyRadiusM: 420,
    }),
  ];
  return {
    manifest: baseGeneratedManifest(ctx.family, ctx.seed, ctx.caseName, "latency-sweep", "Seeded ADS-B arrival latency relative to measurement time.", ["latency", "stream", "adsb"]),
    observations,
    config: { family: ctx.family, seed: ctx.seed, case: ctx.caseName, version: 1, generator: "latency-sweep", latency_sec: latencySec },
    world: { family: ctx.family, seed: ctx.seed, latency_sec: latencySec },
    truth: { targets: [{ id: "aircraft-n123ab", latitude: 40.7186, longitude: -74.0115 }] },
    scoring: { metric: "latency-sweep", expected_track_count: 1, max_track_count: 1, must_remain_tracked_after_gap: true },
    acceptModel: "adsb-camera",
  };
}
