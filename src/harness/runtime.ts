import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";

import { scenarioOutputDir } from "../paths.js";
import { sameJSON, stableJSONString } from "../lib/json.js";
import { formatAtlasTime } from "../lib/time.js";
import { observationArrivalAt } from "./checkpoint.js";
import { loadScenarioDir, loadScenarioManifest, listScenarios, resolveScenario } from "./scenarios.js";
import { readReplayConfig, runStreamReplay } from "./stream-replay.js";
import { scoreScenarioRun } from "./scoring.js";
import { getModel, modelNames } from "../../models/index.js";
import type {
  BenchmarkOptions,
  BenchmarkResult,
  CheckResult,
  FusionSession,
  JSONValue,
  ReplaySummary,
  RunOptions,
  ScenarioObservation,
  ScenarioRun,
  TrackUpdate,
} from "./types.js";

export function defaultModelForScenario(scenarioDir: string, override?: string): string {
  if (override) {
    return override;
  }
  const manifest = loadScenarioManifest(scenarioDir);
  if (manifest && typeof manifest.model === "string" && manifest.model !== "") {
    return manifest.model;
  }
  if (manifest && manifest.template === "adsb-camera") {
    return "adsb-camera";
  }
  return "reference";
}

export async function runScenario(name: string, options: RunOptions = {}): Promise<ScenarioRun> {
  const scenario = resolveScenario(name);
  const model = defaultModelForScenario(scenario.dir, options.model);
  return runScenarioFromDir(scenario.id, scenario.dir, scenarioOutputDir(scenario.id), { ...options, model });
}

export async function runScenarioFromDir(
  name: string,
  scenarioDirPath: string,
  scenarioOut: string,
  options: RunOptions = {},
): Promise<ScenarioRun> {
  const model = getModel(options.model || "reference");
  const observations = loadScenarioDir(scenarioDirPath);
  const replayOptions = readReplayConfig(scenarioDirPath, {
    tickMs: options.tickMs,
    speed: options.speed ?? 0,
  });

  fs.rmSync(scenarioOut, { recursive: true, force: true });
  fs.mkdirSync(scenarioOut, { recursive: true });

  const session = model.createSession({ scenarioDir: scenarioDirPath });
  const started = performance.now();
  try {
    const replay = await runStreamReplay(observations, session, replayOptions);
    const durationMs = performance.now() - started;

    const result = {
      trackUpdates: dedupeLatestTracks(replay.trackUpdates),
      provenance: replay.provenance,
    };
    const checkpoint = checkpointFromObservations(observations);
    const summary: ReplaySummary = {
      checkpoint_observation_id: checkpoint?.observation_id || "",
      checkpoint_observed_at: checkpoint?.observed_at || "",
      engine: model.name,
      observation_count: observations.length,
      provenance_count: result.provenance.length,
      track_update_count: result.trackUpdates.length,
      tick_count: replay.tickCount,
      sim_duration_ms: replay.simDurationMs,
    };

    writeJSON(path.join(scenarioOut, "summary.json"), summary);
    writeJSON(path.join(scenarioOut, "checkpoint.json"), checkpoint || {});
    writeNDJSON(path.join(scenarioOut, "track-updates.ndjson"), result.trackUpdates);
    writeNDJSON(path.join(scenarioOut, "provenance.ndjson"), result.provenance);
    writeNDJSON(path.join(scenarioOut, "stream-log.ndjson"), replay.streamLog);

    return {
      name,
      model: model.name,
      observations,
      result,
      checkpoint,
      summary,
      streamLog: replay.streamLog,
      durationMs,
      outDir: scenarioOut,
    };
  } finally {
    await closeSession(session);
  }
}

export async function runAll(options: RunOptions = {}): Promise<ScenarioRun[]> {
  const runs: ScenarioRun[] = [];
  for (const scenario of listScenarios()) {
    runs.push(await runScenario(scenario.id, options));
  }
  return runs;
}

export async function checkScenario(name: string, options: RunOptions = {}): Promise<CheckResult> {
  const scenario = resolveScenario(name);
  const run = await runScenario(name, { ...options, speed: options.speed ?? 0, model: options.model });
  const expectedPath = path.join(scenario.dir, "expected", "summary.json");
  if (!fs.existsSync(expectedPath)) {
    return {
      ok: false,
      run,
      message: `${name}: missing expected summary ${expectedPath}`,
    };
  }
  const expected = JSON.parse(fs.readFileSync(expectedPath, "utf8")) as ReplaySummary;
  const score = scoreScenarioRun(run, scenario.dir);
  if (!sameJSON(run.summary, expected)) {
    return {
      ok: false,
      run,
      expected,
      got: run.summary,
      message: `${name}: summary mismatch`,
    };
  }
  if (!score.stream_match) {
    return {
      ok: false,
      run,
      message: `${name}: stream timeline mismatch`,
    };
  }
  return { ok: true, run, expected };
}

export async function checkAll(options: RunOptions = {}): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  for (const scenario of listScenarios()) {
    results.push(await checkScenario(scenario.id, options));
  }
  return results;
}

export async function benchmark(options: BenchmarkOptions = {}): Promise<BenchmarkResult[]> {
  const iterations = options.iterations || 25;
  const models = options.model ? [options.model] : modelNames();
  const scenarios = listScenarios();
  const results: BenchmarkResult[] = [];
  const runOptions = { ...options, speed: options.speed ?? 0 };

  for (const scenario of scenarios) {
    for (const modelName of models) {
      const qualityRun = await runScenario(scenario.id, { ...runOptions, model: modelName });
      const score = scoreScenarioRun(qualityRun, scenario.dir);
      const samples = [qualityRun.durationMs];
      for (let i = 1; i < iterations; i++) {
        samples.push((await runScenario(scenario.id, { ...runOptions, model: modelName })).durationMs);
      }
      results.push({
        scenario: scenario.id,
        model: modelName,
        iterations,
        min_ms: Math.min(...samples),
        max_ms: Math.max(...samples),
        mean_ms: samples.reduce((sum, sample) => sum + sample, 0) / samples.length,
        behavior_match: score.behavior_match,
        summary_match: score.summary_match,
        actual_track_count: qualityRun.summary.track_update_count,
        expected_track_count: score.expected_track_count,
        track_count_match: score.track_count_match,
        truth_position_error_m: score.truth_position_error_m,
      });
    }
  }

  fs.mkdirSync(scenarioOutputDir("benchmark"), { recursive: true });
  writeJSON(path.join(scenarioOutputDir("benchmark"), "benchmark-summary.json"), {
    iterations,
    models,
    results,
  });
  return results;
}

async function closeSession(session: FusionSession): Promise<void> {
  if (session.close) {
    await session.close();
  }
}

function dedupeLatestTracks(updates: TrackUpdate[]): TrackUpdate[] {
  const byTrack = new Map<string, TrackUpdate>();
  for (const update of updates) {
    byTrack.set(update.track_id, update);
  }
  return [...byTrack.values()].sort((a, b) => a.track_id.localeCompare(b.track_id));
}

function checkpointFromObservations(observations: ScenarioObservation[]): import("./types.js").Checkpoint | null {
  if (observations.length === 0) {
    return null;
  }
  let latest = observations[0];
  for (const obs of observations.slice(1)) {
    const arrival = observationArrivalAt(obs);
    const latestArrival = observationArrivalAt(latest);
    if (
      arrival > latestArrival ||
      (arrival.getTime() === latestArrival.getTime() && obs.observationId > latest.observationId) ||
      (arrival.getTime() === latestArrival.getTime() && obs.observationId === latest.observationId && obs.version > latest.version)
    ) {
      latest = obs;
    }
  }
  return {
    observation_id: latest.observationId,
    observed_at: formatAtlasTime(observationArrivalAt(latest)),
  };
}

function writeJSON(file: string, value: JSONValue | object): void {
  fs.writeFileSync(file, stableJSONString(value));
}

function writeNDJSON(file: string, values: object[]): void {
  fs.writeFileSync(file, values.map((value) => JSON.stringify(value)).join("\n") + (values.length ? "\n" : ""));
}
