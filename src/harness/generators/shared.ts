import fs from "node:fs";
import path from "node:path";

import { generatedDir, generatedOutDir } from "../../paths.js";
import { stableJSONString } from "../../lib/json.js";
import { formatAtlasTime } from "../../lib/time.js";
import type { ScenarioManifest } from "../authoring.js";
import type { JSONValue, ReplaySummary } from "../types.js";
import type { RawObservation } from "../observation-builders.js";

export const GENERATED_SAMPLE_LIMIT = 5;

export interface GeneratorContext {
  family: string;
  seed: string;
  caseName: string;
  name: string;
  targetDir: string;
  random: () => number;
  index: number;
}

export interface GeneratedCasePayload {
  manifest: ScenarioManifest;
  observations: RawObservation[];
  config: Record<string, JSONValue>;
  world: Record<string, JSONValue>;
  truth: Record<string, JSONValue>;
  scoring: Record<string, JSONValue>;
  acceptModel?: string;
}

export function seededRandom(seed: string): () => number {
  let state = 2166136261;
  for (const char of seed) {
    state ^= char.charCodeAt(0);
    state = Math.imul(state, 16777619);
  }
  return () => {
    state += 0x6D2B79F5;
    let t = state;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function signedJitter(random: () => number, spread: number): number {
  return (random() * 2 - 1) * spread;
}

export function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function resolveGeneratedDir(
  family: string,
  seed: string,
  caseName: string,
  count: number,
  sampleRoot = generatedDir,
  bulkRoot = generatedOutDir,
): string {
  const outputToGit = count <= GENERATED_SAMPLE_LIMIT;
  return outputToGit
    ? path.join(sampleRoot, family, seed, caseName)
    : path.join(bulkRoot, family, seed, caseName);
}

export function baseGeneratedManifest(
  family: string,
  seed: string,
  caseName: string,
  template: string,
  description: string,
  tags: string[],
): ScenarioManifest {
  const name = `${family}-${seed}-${caseName}`;
  return {
    name,
    kind: "generated",
    template,
    description,
    artifacts: {
      config: "config.json",
      observations: "observations.ndjson",
      expected_metrics: "expected/metrics.json",
      expected_summary: "expected/summary.json",
      world: "world.json",
      truth: "truth.json",
      scoring: "scoring.json",
    },
    generator: { family, seed, case: caseName, version: 1 },
    tags: ["generated", ...tags],
    replay: { tick_ms: 1000, speed: 0 },
  };
}

export function writeGeneratedCase(targetDir: string, payload: GeneratedCasePayload): void {
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(targetDir, "expected"), { recursive: true });
  fs.writeFileSync(path.join(targetDir, "scenario.json"), stableJSONString(payload.manifest));
  fs.writeFileSync(
    path.join(targetDir, "observations.ndjson"),
    payload.observations.map((obs) => JSON.stringify(obs)).join("\n") + "\n",
  );
  writeJSON(path.join(targetDir, "config.json"), payload.config);
  writeJSON(path.join(targetDir, "world.json"), payload.world);
  writeJSON(path.join(targetDir, "truth.json"), payload.truth);
  writeJSON(path.join(targetDir, "scoring.json"), payload.scoring);
}

export function placeholderMetrics(metric: string, score = 100): Record<string, JSONValue> {
  return {
    score,
    metric,
    notes: "Deterministic placeholder metrics for generated sample plumbing.",
  };
}

export function summaryForGenerated(
  observations: RawObservation[],
  engine: string,
  tickCount: number,
  simDurationMs: number,
): ReplaySummary {
  const last = observations[observations.length - 1];
  return {
    checkpoint_observation_id: last?.observation_id || "",
    checkpoint_observed_at: last?.observed_at || "",
    engine,
    observation_count: observations.length,
    provenance_count: observations.length,
    track_update_count: observations.length,
    tick_count: tickCount,
    sim_duration_ms: simDurationMs,
  };
}

function writeJSON(file: string, value: object): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, stableJSONString(value));
}
