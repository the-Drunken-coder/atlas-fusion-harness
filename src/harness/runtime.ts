import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";

import { outDir, scenarioExpectedSummaryPath } from "../paths.js";
import { sameJSON, stableJSONString } from "../lib/json.js";
import { loadScenario, scenarioNames } from "./scenarios.js";
import { getModel } from "../models/index.js";
import { formatAtlasTime } from "../lib/time.js";
import type {
  BenchmarkOptions,
  BenchmarkResult,
  Checkpoint,
  CheckResult,
  JSONValue,
  ReplaySummary,
  RunOptions,
  ScenarioObservation,
  ScenarioRun,
} from "./types.js";

export function runScenario(name: string, options: RunOptions = {}): ScenarioRun {
  const model = getModel(options.model || "reference");
  const observations = loadScenario(name);
  const scenarioOut = path.join(outDir, name);

  fs.rmSync(scenarioOut, { recursive: true, force: true });
  fs.mkdirSync(scenarioOut, { recursive: true });

  const started = performance.now();
  const result = model.fuse(observations);
  const durationMs = performance.now() - started;
  const checkpoint = checkpointFromObservations(observations);
  const summary: ReplaySummary = {
    checkpoint_observation_id: checkpoint?.observation_id || "",
    checkpoint_observed_at: checkpoint?.observed_at || "",
    engine: model.name,
    observation_count: observations.length,
    provenance_count: result.provenance.length,
    track_update_count: result.trackUpdates.length,
  };

  writeJSON(path.join(scenarioOut, "summary.json"), summary);
  writeJSON(path.join(scenarioOut, "checkpoint.json"), checkpoint || {});
  writeNDJSON(path.join(scenarioOut, "track-updates.ndjson"), result.trackUpdates);
  writeNDJSON(path.join(scenarioOut, "provenance.ndjson"), result.provenance);

  return {
    name,
    model: model.name,
    observations,
    result,
    checkpoint,
    summary,
    durationMs,
    outDir: scenarioOut,
  };
}

export function runAll(options: RunOptions = {}): ScenarioRun[] {
  return scenarioNames().map((name) => runScenario(name, options));
}

export function checkScenario(name: string, options: RunOptions = {}): CheckResult {
  const run = runScenario(name, options);
  const expectedPath = scenarioExpectedSummaryPath(name);
  if (!fs.existsSync(expectedPath)) {
    return {
      ok: false,
      run,
      message: `${name}: missing expected summary ${expectedPath}`,
    };
  }
  const expected = JSON.parse(fs.readFileSync(expectedPath, "utf8")) as ReplaySummary;
  if (!sameJSON(run.summary, expected)) {
    return {
      ok: false,
      run,
      expected,
      got: run.summary,
      message: `${name}: summary mismatch`,
    };
  }
  return { ok: true, run, expected };
}

export function checkAll(options: RunOptions = {}): CheckResult[] {
  return scenarioNames().map((name) => checkScenario(name, options));
}

export function benchmark(options: BenchmarkOptions = {}): BenchmarkResult[] {
  const iterations = options.iterations || 25;
  const scenarios = scenarioNames();
  const modelName = options.model || "reference";
  const results: BenchmarkResult[] = [];

  for (const scenario of scenarios) {
    const samples = [];
    for (let i = 0; i < iterations; i++) {
      samples.push(runScenario(scenario, { model: modelName }).durationMs);
    }
    results.push({
      scenario,
      model: modelName,
      iterations,
      min_ms: Math.min(...samples),
      max_ms: Math.max(...samples),
      mean_ms: samples.reduce((sum, sample) => sum + sample, 0) / samples.length,
    });
  }

  fs.mkdirSync(outDir, { recursive: true });
  writeJSON(path.join(outDir, "benchmark-summary.json"), {
    model: modelName,
    iterations,
    results,
  });
  return results;
}

function checkpointFromObservations(observations: ScenarioObservation[]): Checkpoint | null {
  if (observations.length === 0) {
    return null;
  }
  let latest = observations[0];
  for (const obs of observations.slice(1)) {
    if (
      obs.observedAt > latest.observedAt ||
      (obs.observedAt.getTime() === latest.observedAt.getTime() && obs.observationId > latest.observationId)
    ) {
      latest = obs;
    }
  }
  return {
    observation_id: latest.observationId,
    observed_at: formatAtlasTime(latest.observedAt),
  };
}

function writeJSON(file: string, value: JSONValue | object): void {
  fs.writeFileSync(file, stableJSONString(value));
}

function writeNDJSON(file: string, values: object[]): void {
  fs.writeFileSync(file, values.map((value) => JSON.stringify(value)).join("\n") + (values.length ? "\n" : ""));
}
