import fs from "node:fs";
import path from "node:path";

import { haversineMeters } from "../lib/geo.js";
import { sameJSON } from "../lib/json.js";
import type { ExpectedStreamRules, JSONValue, ReplaySummary, ScenarioRun, StreamTickLog, TrackUpdate } from "./types.js";
import type { ScenarioScore } from "./types.js";

export function scoreScenarioRun(run: ScenarioRun, scenarioDir: string): ScenarioScore {
  const expectedPath = path.join(scenarioDir, "expected", "summary.json");
  const expected = fs.existsSync(expectedPath)
    ? JSON.parse(fs.readFileSync(expectedPath, "utf8")) as ReplaySummary
    : null;
  const expectedTrackCount = readExpectedTrackCount(scenarioDir);
  const truth = readTruthPosition(scenarioDir);
  const fused = readFusedPosition(run.result.trackUpdates);
  const truthPositionErrorM = truth && fused
    ? haversineMeters(truth.latitude, truth.longitude, fused.latitude, fused.longitude)
    : null;
  const streamRules = readExpectedStreamRules(scenarioDir);
  const streamMatch = streamRules ? evaluateStreamRules(run.streamLog, run.result.trackUpdates, streamRules) : true;

  return {
    behavior_match: expected ? behaviorMatches(run.summary, expected) : false,
    summary_match: expected ? sameJSON(run.summary, expected) : false,
    stream_match: streamMatch,
    expected_track_count: expectedTrackCount,
    track_count_match: expectedTrackCount === null
      ? false
      : run.summary.track_update_count === expectedTrackCount,
    truth_position_error_m: truthPositionErrorM,
  };
}

function behaviorMatches(actual: ReplaySummary, expected: ReplaySummary): boolean {
  return actual.checkpoint_observation_id === expected.checkpoint_observation_id
    && actual.checkpoint_observed_at === expected.checkpoint_observed_at
    && actual.observation_count === expected.observation_count
    && actual.provenance_count === expected.provenance_count
    && actual.track_update_count === expected.track_update_count
    && actual.tick_count === expected.tick_count;
}

function readExpectedStreamRules(scenarioDir: string): ExpectedStreamRules | null {
  const streamPath = path.join(scenarioDir, "expected", "stream.json");
  if (fs.existsSync(streamPath)) {
    return JSON.parse(fs.readFileSync(streamPath, "utf8")) as ExpectedStreamRules;
  }
  const scoringPath = path.join(scenarioDir, "scoring.json");
  if (!fs.existsSync(scoringPath)) {
    return null;
  }
  const scoring = JSON.parse(fs.readFileSync(scoringPath, "utf8")) as ExpectedStreamRules & Record<string, unknown>;
  if (
    scoring.min_track_count_at_end !== undefined ||
    scoring.max_track_count !== undefined ||
    scoring.must_remain_tracked_after_gap !== undefined
  ) {
    return {
      min_track_count_at_end: scoring.min_track_count_at_end,
      max_track_count: scoring.max_track_count,
      must_remain_tracked_after_gap: scoring.must_remain_tracked_after_gap,
    };
  }
  return null;
}

function evaluateStreamRules(
  streamLog: StreamTickLog[],
  finalTracks: TrackUpdate[],
  rules: ExpectedStreamRules,
): boolean {
  const finalTrackCount = finalTracks.length;
  if (rules.min_track_count_at_end !== undefined && finalTrackCount < rules.min_track_count_at_end) {
    return false;
  }
  if (rules.max_track_count !== undefined) {
    for (const tick of streamLog) {
      if (tick.active_track_count > rules.max_track_count) {
        return false;
      }
    }
    if (finalTrackCount > rules.max_track_count) {
      return false;
    }
  }
  if (rules.must_remain_tracked_after_gap && streamLog.length > 0) {
    const afterFirstTrack = streamLog.filter((tick) => tick.active_track_count > 0);
    if (afterFirstTrack.length === 0) {
      return false;
    }
    const minActive = Math.min(...afterFirstTrack.map((tick) => tick.active_track_count));
    if (minActive < 1) {
      return false;
    }
  }
  return true;
}

function readExpectedTrackCount(scenarioDir: string): number | null {
  const scoringPath = path.join(scenarioDir, "scoring.json");
  if (fs.existsSync(scoringPath)) {
    const scoring = JSON.parse(fs.readFileSync(scoringPath, "utf8")) as { expected_track_count?: unknown };
    if (typeof scoring.expected_track_count === "number" && Number.isFinite(scoring.expected_track_count)) {
      return scoring.expected_track_count;
    }
  }
  const summaryPath = path.join(scenarioDir, "expected", "summary.json");
  if (!fs.existsSync(summaryPath)) {
    return null;
  }
  const summary = JSON.parse(fs.readFileSync(summaryPath, "utf8")) as ReplaySummary;
  return summary.track_update_count;
}

function readTruthPosition(scenarioDir: string): { latitude: number; longitude: number } | null {
  const truthPath = path.join(scenarioDir, "truth.json");
  if (!fs.existsSync(truthPath)) {
    return null;
  }
  const truth = JSON.parse(fs.readFileSync(truthPath, "utf8")) as {
    targets?: Array<{ latitude?: unknown; longitude?: unknown }>;
  };
  const target = truth.targets?.[0];
  if (!target || typeof target.latitude !== "number" || typeof target.longitude !== "number") {
    return null;
  }
  return { latitude: target.latitude, longitude: target.longitude };
}

function readFusedPosition(trackUpdates: TrackUpdate[]): { latitude: number; longitude: number } | null {
  const track = trackUpdates[0];
  if (!track) {
    return null;
  }
  const components = asRecord(asRecord(track.json)?.components);
  const telemetry = asRecord(components?.telemetry);
  if (!telemetry || typeof telemetry.latitude !== "number" || typeof telemetry.longitude !== "number") {
    return null;
  }
  return { latitude: telemetry.latitude, longitude: telemetry.longitude };
}

function asRecord(value: JSONValue | undefined): Record<string, JSONValue> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, JSONValue> : null;
}
