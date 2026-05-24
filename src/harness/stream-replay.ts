import { observationArrivalAt } from "./checkpoint.js";
import { formatAtlasTime } from "../lib/time.js";
import { loadScenarioManifest } from "./scenarios.js";
import type { FusionSession, ReplayConfig, ScenarioObservation, StreamTickLog } from "./types.js";

export interface StreamReplayOptions {
  tickMs: number;
  speed: number;
}

export interface StreamReplayResult {
  streamLog: StreamTickLog[];
  tickCount: number;
  simDurationMs: number;
  trackUpdates: import("./types.js").TrackUpdate[];
  provenance: import("./types.js").ProvenanceRecord[];
}

const DEFAULT_REPLAY: ReplayConfig = { tick_ms: 1000, speed: 0 };

export function readReplayConfig(scenarioDir: string, overrides: Partial<StreamReplayOptions> = {}): StreamReplayOptions {
  const manifest = loadScenarioManifest(scenarioDir);
  const replay = manifest?.replay;
  let tickMs = DEFAULT_REPLAY.tick_ms;
  let speed = DEFAULT_REPLAY.speed;
  if (replay && typeof replay === "object" && !Array.isArray(replay)) {
    const replayObj = replay as Record<string, unknown>;
    if (typeof replayObj.tick_ms === "number" && Number.isFinite(replayObj.tick_ms) && replayObj.tick_ms > 0) {
      tickMs = replayObj.tick_ms;
    }
    if (typeof replayObj.speed === "number" && Number.isFinite(replayObj.speed) && replayObj.speed >= 0) {
      speed = replayObj.speed;
    }
  }
  if (overrides.tickMs !== undefined) {
    tickMs = overrides.tickMs;
  }
  if (overrides.speed !== undefined) {
    speed = overrides.speed;
  }
  return { tickMs, speed };
}

export function simBounds(observations: ScenarioObservation[]): { startMs: number; endMs: number } {
  if (observations.length === 0) {
    return { startMs: 0, endMs: 0 };
  }
  let startMs = Number.POSITIVE_INFINITY;
  let endMs = 0;
  for (const obs of observations) {
    const arrival = observationArrivalAt(obs).getTime();
    startMs = Math.min(startMs, arrival);
    endMs = Math.max(endMs, arrival);
  }
  return { startMs, endMs };
}

export async function fuseSessionBatch(
  session: FusionSession,
  observations: ScenarioObservation[],
): Promise<import("./types.js").ModelResult> {
  const result = session.fuseBatch(observations);
  return result instanceof Promise ? result : result;
}

export async function runStreamReplay(
  observations: ScenarioObservation[],
  session: FusionSession,
  options: StreamReplayOptions,
): Promise<StreamReplayResult> {
  const sorted = [...observations].sort((a, b) => {
    const arrivalA = observationArrivalAt(a).getTime();
    const arrivalB = observationArrivalAt(b).getTime();
    return arrivalA - arrivalB || a.observationId.localeCompare(b.observationId) || a.version - b.version;
  });
  const { startMs, endMs } = simBounds(sorted);
  const streamLog: StreamTickLog[] = [];
  const trackUpdates: StreamReplayResult["trackUpdates"] = [];
  const provenance: StreamReplayResult["provenance"] = [];
  const activeTrackIds = new Set<string>();
  let cumulativeTrackUpdates = 0;
  let tickCount = 0;
  let cursorMs = startMs;
  const tickMs = options.tickMs;

  while (cursorMs <= endMs + tickMs) {
    const windowEnd = cursorMs;
    const windowStart = tickCount === 0 ? Number.NEGATIVE_INFINITY : cursorMs - tickMs;
    const batch = sorted.filter((obs) => {
      const arrival = observationArrivalAt(obs).getTime();
      return arrival > windowStart && arrival <= windowEnd;
    });

    if (batch.length > 0) {
      const result = await fuseSessionBatch(session, batch);
      trackUpdates.push(...result.trackUpdates);
      provenance.push(...result.provenance);
      cumulativeTrackUpdates += result.trackUpdates.length;
      for (const update of result.trackUpdates) {
        activeTrackIds.add(update.track_id);
      }
    }

    streamLog.push({
      sim_time: formatAtlasTime(new Date(cursorMs)),
      batch_size: batch.length,
      track_update_count: cumulativeTrackUpdates,
      active_track_count: activeTrackIds.size,
    });
    tickCount++;

    if (options.speed > 0 && tickMs > 0) {
      await sleep(tickMs / options.speed);
    }
    cursorMs += tickMs;
  }

  return {
    streamLog,
    tickCount,
    simDurationMs: Math.max(0, endMs - startMs),
    trackUpdates,
    provenance,
  };
}

async function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return;
  }
  await new Promise((resolve) => setTimeout(resolve, ms));
}
