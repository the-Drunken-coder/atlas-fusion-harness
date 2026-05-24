import fs from "node:fs";
import path from "node:path";

import { generatedDir, outDir, scenariosDir } from "../paths.js";
import { stableJSONString } from "../lib/json.js";
import { defaultModelForScenario, runScenarioFromDir } from "./runtime.js";
import { normalizeObservation, resolveScenario } from "./scenarios.js";
import { generateFamilyScenarios, GENERATOR_FAMILIES } from "./generators/index.js";
import {
  adsbObservation,
  bearingObservation,
  cameraObservation,
  pointObservation,
  type RawObservation,
} from "./observation-builders.js";
import type { JSONValue, ReplaySummary } from "./types.js";

export type { RawObservation };
export { GENERATOR_FAMILIES };

export type ScenarioTemplate = "point" | "bearing" | "adsb-camera";

export interface ScenarioManifest {
  name: string;
  kind: string;
  template: string;
  description: string;
  artifacts: Record<string, JSONValue>;
  model?: string;
  replay?: Record<string, JSONValue>;
  generator?: Record<string, JSONValue>;
  tags?: string[];
  notes?: string;
  world?: JSONValue;
  truth?: JSONValue;
  scoring?: JSONValue;
  extensions?: Record<string, JSONValue>;
}

export interface ScaffoldOptions {
  template: ScenarioTemplate;
  force?: boolean;
  rootDir?: string;
}

export interface AcceptOptions {
  model?: string;
  rootDir?: string;
  outputRoot?: string;
}

export interface ValidationIssue {
  scenario: string;
  file: string;
  message: string;
}

export interface GeneratedScenario {
  name: string;
  directory: string;
}

export interface GenerateOptions {
  sampleRoot?: string;
  bulkRoot?: string;
}

const SCENARIO_NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

export function scaffoldScenario(name: string, options: ScaffoldOptions): string {
  assertScenarioName(name);
  const rootDir = options.rootDir || scenariosDir;
  const targetDir = path.join(rootDir, name);
  if (fs.existsSync(targetDir) && !options.force) {
    throw new Error(`scenario "${name}" already exists; pass --force to replace it`);
  }

  const template = templateScenario(name, options.template);
  fs.rmSync(targetDir, { recursive: true, force: true });
  writeScenarioArtifacts(targetDir, template.manifest, template.observations);
  return targetDir;
}

export async function acceptScenario(name: string, options: AcceptOptions = {}): Promise<ReplaySummary> {
  const outputRoot = options.outputRoot || outDir;
  const dir = options.rootDir
    ? path.join(options.rootDir, name)
    : resolveScenario(name).dir;
  if (!fs.existsSync(dir)) {
    throw new Error(`unknown scenario "${name}"`);
  }
  const model = options.model || defaultModelForScenario(dir);
  const run = await runScenarioFromDir(name, dir, path.join(outputRoot, name.replace(/\//g, "__")), {
    model,
  });
  const expectedDir = path.join(dir, "expected");
  fs.mkdirSync(expectedDir, { recursive: true });
  fs.writeFileSync(path.join(expectedDir, "summary.json"), stableJSONString(run.summary));
  fs.writeFileSync(path.join(expectedDir, "stream.json"), stableJSONString(streamExpectationFromLog(run.streamLog)));
  return run.summary;
}

function streamExpectationFromLog(streamLog: import("./types.js").StreamTickLog[]): import("./types.js").ExpectedStreamRules {
  const activeCounts = streamLog.map((tick) => tick.active_track_count);
  const maxActive = activeCounts.length ? Math.max(...activeCounts) : 0;
  return {
    min_track_count_at_end: maxActive > 0 ? maxActive : undefined,
    max_track_count: maxActive > 0 ? maxActive : undefined,
    must_remain_tracked_after_gap: maxActive > 0 ? true : undefined,
  };
}

export function validateScenarios(name?: string, rootDir = scenariosDir): ValidationIssue[] {
  const names = name ? [name] : scenarioDirectoryNames(rootDir);
  return names.flatMap((scenarioName) => validateScenario(scenarioName, rootDir));
}

export function generateScenarios(family: string, seed: string, count = 1, options: GenerateOptions = {}): GeneratedScenario[] {
  return generateFamilyScenarios(family, seed, count, options).map((entry) => ({
    name: entry.name,
    directory: entry.directory,
  }));
}

export function templateScenario(name: string, template: ScenarioTemplate): { manifest: ScenarioManifest; observations: RawObservation[] } {
  if (template === "point") {
    return {
      manifest: baseManifest(name, template, "Single point sighting baseline."),
      observations: [pointObservation({
        observationId: `obs-${name}-001`,
        sourceAssetId: "asset-alpha",
        targetEntityId: "target-alpha",
        observedAt: new Date("2026-01-01T00:07:00Z"),
        latitude: 40.7135,
        longitude: -74.0055,
        uncertaintyRadiusM: 25,
      })],
    };
  }
  if (template === "bearing") {
    return {
      manifest: baseManifest(name, template, "Line-of-bearing plus point sighting starter scenario."),
      observations: [
        bearingObservation({
          observationId: `obs-${name}-bearing-001`,
          sourceAssetId: "asset-alpha",
          observedAt: new Date("2026-01-01T00:06:00Z"),
          observerLatitude: 40.7128,
          observerLongitude: -74.006,
          azimuthDeg: 42.1,
          elevationDeg: 8.5,
        }),
        pointObservation({
          observationId: `obs-${name}-point-001`,
          sourceAssetId: "asset-bravo",
          targetEntityId: "target-alpha",
          observedAt: new Date("2026-01-01T00:08:00Z"),
          latitude: 40.714,
          longitude: -74.004,
          uncertaintyRadiusM: 18,
        }),
      ],
    };
  }
  if (template === "adsb-camera") {
    return {
      manifest: baseManifest(name, template, "ADS-B identity plus camera bearing association starter scenario."),
      observations: adsbCameraObservations(name),
    };
  }
  throw new Error(`unknown scenario template "${template}"`);
}

function validateScenario(name: string, rootDir: string): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const dir = path.join(rootDir, name);
  const observationsPath = path.join(dir, "observations.ndjson");
  const manifestPath = path.join(dir, "scenario.json");
  const expectedSummaryPath = path.join(dir, "expected", "summary.json");

  if (!fs.existsSync(dir)) {
    return [{ scenario: name, file: dir, message: "scenario directory does not exist" }];
  }
  if (fs.existsSync(manifestPath)) {
    validateManifest(name, manifestPath, issues);
  }
  if (!fs.existsSync(observationsPath)) {
    issues.push({ scenario: name, file: observationsPath, message: "missing observations.ndjson" });
  } else {
    validateObservationFile(name, observationsPath, issues);
  }
  if (!fs.existsSync(expectedSummaryPath)) {
    issues.push({ scenario: name, file: expectedSummaryPath, message: "missing expected summary" });
  }
  return issues;
}

function validateManifest(name: string, file: string, issues: ValidationIssue[]): void {
  let manifest: unknown;
  try {
    manifest = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    issues.push({ scenario: name, file, message: `invalid scenario.json: ${errorMessage(err)}` });
    return;
  }
  const record = asRecord(manifest);
  if (!record) {
    issues.push({ scenario: name, file, message: "scenario.json must be an object" });
    return;
  }
  for (const field of ["name", "kind", "template", "description"]) {
    if (typeof record[field] !== "string" || record[field] === "") {
      issues.push({ scenario: name, file, message: `scenario.json requires string field ${field}` });
    }
  }
  if (!asRecord(record.artifacts)) {
    issues.push({ scenario: name, file, message: "scenario.json requires artifacts object" });
  }
  if (record.name !== undefined && record.name !== name) {
    issues.push({ scenario: name, file, message: `scenario.json name "${String(record.name)}" does not match directory name "${name}"` });
  }
}

function validateObservationFile(name: string, file: string, issues: ValidationIssue[]): void {
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) {
      return;
    }
    let raw: unknown;
    const location = `${file}:${index + 1}`;
    try {
      raw = JSON.parse(trimmed);
      normalizeObservation(raw as RawObservation);
    } catch (err) {
      issues.push({ scenario: name, file: location, message: errorMessage(err) });
      return;
    }
    validateObservationPayload(name, location, raw as RawObservation, issues);
  });
}

function validateObservationPayload(name: string, file: string, raw: RawObservation, issues: ValidationIssue[]): void {
  const json = asRecord(raw.json);
  if (!json) {
    issues.push({ scenario: name, file, message: "json payload must be an object" });
    return;
  }
  if (json.latest_sighting) {
    issues.push({ scenario: name, file, message: "payload uses deprecated latest_sighting; use json.latest_telemetry" });
    return;
  }
  if (!json.latest_telemetry) {
    if (json.kind || json.position) {
      issues.push({ scenario: name, file, message: "payload uses stale top-level kind/position shape; use json.latest_telemetry" });
    } else {
      issues.push({ scenario: name, file, message: "payload is missing latest_telemetry" });
    }
    return;
  }
  const telemetry = asRecord(json.latest_telemetry);
  const data = asRecord(telemetry?.data);
  const kind = asString(telemetry?.kind);
  if (!telemetry || !kind || !data) {
    issues.push({ scenario: name, file, message: "latest_telemetry requires kind and data object" });
    return;
  }
  if (telemetry.observed_at !== undefined && Number.isNaN(new Date(String(telemetry.observed_at)).getTime())) {
    issues.push({ scenario: name, file, message: "latest_telemetry.observed_at must be RFC 3339" });
  }
  if (kind === "point") {
    requireNumbers(name, file, data, issues, ["latitude", "longitude"]);
  } else if (kind === "line_of_bearing") {
    requireNumbers(name, file, data, issues, ["observer_latitude", "observer_longitude", "azimuth_deg"]);
  } else {
    issues.push({ scenario: name, file, message: `unsupported latest_telemetry.kind "${kind}"` });
  }

  const sourceType = asString(asRecord(json.source)?.type);
  if (sourceType === "adsb") {
    if (kind !== "point") {
      issues.push({ scenario: name, file, message: "ADS-B observations must use point telemetry" });
    }
    if (!asRecord(json.entity)) {
      issues.push({ scenario: name, file, message: "ADS-B observations require entity metadata" });
    }
  }
  if (sourceType === "camera") {
    if (kind !== "line_of_bearing") {
      issues.push({ scenario: name, file, message: "camera observations must use line_of_bearing telemetry" });
    }
    if (asString(asRecord(json.classification)?.kind) !== "aircraft") {
      issues.push({ scenario: name, file, message: "camera observations require aircraft classification" });
    }
    requireNumbers(name, file, data, issues, ["estimated_range_m"]);
  }
}

function writeScenarioArtifacts(targetDir: string, manifest: ScenarioManifest, observations: RawObservation[]): void {
  fs.mkdirSync(path.join(targetDir, "expected"), { recursive: true });
  writeJSON(path.join(targetDir, "scenario.json"), manifest);
  fs.writeFileSync(path.join(targetDir, "observations.ndjson"), observations.map((obs) => JSON.stringify(obs)).join("\n") + "\n");
}

function writeJSON(file: string, value: JSONValue | object): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, stableJSONString(value));
}

function scenarioDirectoryNames(rootDir: string): string[] {
  if (!fs.existsSync(rootDir)) {
    return [];
  }
  return fs.readdirSync(rootDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function assertScenarioName(name: string): void {
  if (!SCENARIO_NAME_PATTERN.test(name)) {
    throw new Error(`invalid scenario name "${name}"; use lowercase letters, numbers, and hyphens`);
  }
}

function baseManifest(name: string, template: ScenarioTemplate, description: string): ScenarioManifest {
  return {
    name,
    kind: "hand-authored",
    template,
    description,
    artifacts: {
      observations: "observations.ndjson",
      expected_summary: "expected/summary.json",
      expected_stream: "expected/stream.json",
    },
    replay: {
      tick_ms: 1000,
      speed: 0,
    },
    tags: [template],
    ...(template === "adsb-camera" ? { model: "adsb-camera" } : {}),
  };
}

function adsbCameraObservations(name: string): RawObservation[] {
  return [
    adsbObservation({
      observationId: `obs-${name}-adsb-001`,
      observedAt: new Date("2026-01-01T00:10:04Z"),
      measuredAt: new Date("2026-01-01T00:10:00Z"),
      targetEntityId: "aircraft-n123ab",
      icao24: "a1b2c3",
      callsign: "N123AB",
      latitude: 40.7182,
      longitude: -74.0128,
      uncertaintyRadiusM: 450,
    }),
    cameraObservation({
      observationId: `obs-${name}-camera-001`,
      observedAt: new Date("2026-01-01T00:10:05Z"),
      measuredAt: new Date("2026-01-01T00:10:05Z"),
      azimuthDeg: 318.4,
      estimatedRangeM: 1150,
      observerLatitude: 40.7128,
      observerLongitude: -74.006,
    }),
    adsbObservation({
      observationId: `obs-${name}-adsb-002`,
      observedAt: new Date("2026-01-01T00:10:09Z"),
      measuredAt: new Date("2026-01-01T00:10:05Z"),
      targetEntityId: "aircraft-n123ab",
      icao24: "a1b2c3",
      callsign: "N123AB",
      latitude: 40.7185,
      longitude: -74.0094,
      uncertaintyRadiusM: 430,
    }),
    cameraObservation({
      observationId: `obs-${name}-camera-002`,
      observedAt: new Date("2026-01-01T00:10:10Z"),
      measuredAt: new Date("2026-01-01T00:10:10Z"),
      azimuthDeg: 331.2,
      estimatedRangeM: 1220,
      observerLatitude: 40.7128,
      observerLongitude: -74.006,
    }),
  ];
}

function requireNumbers(scenario: string, file: string, record: Record<string, JSONValue>, issues: ValidationIssue[], fields: string[]): void {
  for (const field of fields) {
    if (typeof record[field] !== "number" || !Number.isFinite(record[field])) {
      issues.push({ scenario, file, message: `${field} must be numeric` });
    }
  }
}

function asRecord(value: unknown): Record<string, JSONValue> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, JSONValue> : null;
}

function asString(value: JSONValue | undefined): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
