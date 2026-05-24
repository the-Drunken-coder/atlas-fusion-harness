import fs from "node:fs";
import path from "node:path";

import { generatedDir, generatedOutDir, outDir, scenariosDir } from "../paths.js";
import { stableJSONString } from "../lib/json.js";
import { formatAtlasTime } from "../lib/time.js";
import { runScenarioFromDir } from "./runtime.js";
import { normalizeObservation, resolveScenario } from "./scenarios.js";
import type { JSONValue, ReplaySummary } from "./types.js";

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

const GENERATED_SAMPLE_LIMIT = 5;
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

export function acceptScenario(name: string, options: AcceptOptions = {}): ReplaySummary {
  const outputRoot = options.outputRoot || outDir;
  const dir = options.rootDir
    ? path.join(options.rootDir, name)
    : resolveScenario(name).dir;
  if (!fs.existsSync(dir)) {
    throw new Error(`unknown scenario "${name}"`);
  }
  const run = runScenarioFromDir(name, dir, path.join(outputRoot, name.replace(/\//g, "__")), {
    model: options.model,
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
  if (family !== "point-jitter") {
    throw new Error(`unknown generator family "${family}"; available families: point-jitter`);
  }
  if (!Number.isInteger(count) || count <= 0) {
    throw new Error("--count requires a positive integer");
  }
  const outputToGit = count <= GENERATED_SAMPLE_LIMIT;
  const sampleRoot = options.sampleRoot || generatedDir;
  const bulkRoot = options.bulkRoot || generatedOutDir;
  const generated = [];
  const random = seededRandom(`${family}:${seed}`);

  for (let index = 0; index < count; index++) {
    const caseName = `case-${String(index + 1).padStart(3, "0")}`;
    const name = `${family}-${seed}-${caseName}`;
    const targetDir = outputToGit
      ? path.join(sampleRoot, family, seed, caseName)
      : path.join(bulkRoot, family, seed, caseName);
    const baseLat = 40.7128 + signedJitter(random, 0.02);
    const baseLon = -74.006 + signedJitter(random, 0.02);
    const observedAt = new Date(Date.UTC(2026, 0, 1, 0, index, 0));
    const observation = pointObservation({
      observationId: `obs-${name}-001`,
      sourceAssetId: `sensor-${caseName}`,
      targetEntityId: `target-${caseName}`,
      observedAt,
      latitude: round6(baseLat),
      longitude: round6(baseLon),
      uncertaintyRadiusM: 10 + Math.floor(random() * 40),
    });
    const manifest: ScenarioManifest = {
      name,
      kind: "generated",
      template: "point-jitter",
      description: "Deterministic point-sighting jitter sample generated from a seed.",
      artifacts: {
        config: "config.json",
        observations: "observations.ndjson",
        expected_metrics: "expected/metrics.json",
        expected_summary: "expected/summary.json",
        world: "world.json",
        truth: "truth.json",
        scoring: "scoring.json",
      },
      generator: {
        family,
        seed,
        case: caseName,
        version: 1,
      },
      tags: ["generated", "point", "jitter"],
      replay: {
        tick_ms: 1000,
        speed: 0,
      },
    };

    fs.rmSync(targetDir, { recursive: true, force: true });
    writeScenarioArtifacts(targetDir, manifest, [observation]);
    writeJSON(path.join(targetDir, "config.json"), {
      family,
      seed,
      case: caseName,
      version: 1,
      generator: "point-jitter",
    });
    writeJSON(path.join(targetDir, "world.json"), {
      family,
      seed,
      case: caseName,
      sensors: [{ id: `sensor-${caseName}`, type: "point", noise: "jitter" }],
      targets: [{ id: `target-${caseName}`, kind: "generic" }],
    });
    writeJSON(path.join(targetDir, "truth.json"), {
      targets: [{
        id: `target-${caseName}`,
        observed_at: formatAtlasTime(observedAt),
        latitude: round6(baseLat),
        longitude: round6(baseLon),
      }],
    });
    writeJSON(path.join(targetDir, "scoring.json"), {
      metric: "reference-summary",
      expected_track_count: 1,
    });
    writeJSON(path.join(targetDir, "expected", "summary.json"), summaryForGeneratedPoint(observation, "reference"));
    writeJSON(path.join(targetDir, "expected", "metrics.json"), {
      score: 100,
      metric: "reference-summary",
      notes: "Placeholder deterministic metrics for generated sample plumbing.",
    });
    generated.push({ name, directory: targetDir });
  }

  return generated;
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

interface PointObservationOptions {
  observationId: string;
  sourceAssetId: string;
  targetEntityId: string;
  observedAt: Date;
  latitude: number;
  longitude: number;
  uncertaintyRadiusM: number;
}

interface BearingObservationOptions {
  observationId: string;
  sourceAssetId: string;
  observedAt: Date;
  observerLatitude: number;
  observerLongitude: number;
  azimuthDeg: number;
  elevationDeg: number;
}

interface RawObservation {
  observation_id: string;
  source_asset_id: string;
  target_entity_id?: string;
  observed_at: string;
  arrival_at?: string;
  version: number;
  json: Record<string, JSONValue>;
}

function pointObservation(options: PointObservationOptions): RawObservation {
  return {
    observation_id: options.observationId,
    source_asset_id: options.sourceAssetId,
    target_entity_id: options.targetEntityId,
    observed_at: formatAtlasTime(options.observedAt),
    version: 1,
    json: {
      latest_telemetry: {
        observed_at: formatAtlasTime(options.observedAt),
        kind: "point",
        data: {
          latitude: options.latitude,
          longitude: options.longitude,
          uncertainty_radius_m: options.uncertaintyRadiusM,
        },
      },
    },
  };
}

function bearingObservation(options: BearingObservationOptions): RawObservation {
  return {
    observation_id: options.observationId,
    source_asset_id: options.sourceAssetId,
    observed_at: formatAtlasTime(options.observedAt),
    version: 1,
    json: {
      latest_telemetry: {
        observed_at: formatAtlasTime(options.observedAt),
        kind: "line_of_bearing",
        data: {
          observer_latitude: options.observerLatitude,
          observer_longitude: options.observerLongitude,
          azimuth_deg: options.azimuthDeg,
          elevation_deg: options.elevationDeg,
        },
      },
    },
  };
}

function adsbCameraObservations(name: string): RawObservation[] {
  return [
    adsbObservation(name, 1, "2026-01-01T00:10:04Z", "2026-01-01T00:10:00Z", 40.7182, -74.0128, 450),
    cameraObservation(name, 1, "2026-01-01T00:10:05Z", "2026-01-01T00:10:05Z", 318.4, 1150, 420),
    adsbObservation(name, 2, "2026-01-01T00:10:09Z", "2026-01-01T00:10:05Z", 40.7185, -74.0094, 430),
    cameraObservation(name, 2, "2026-01-01T00:10:10Z", "2026-01-01T00:10:10Z", 331.2, 1220, 390),
  ];
}

function adsbObservation(name: string, index: number, observedAt: string, measuredAt: string, latitude: number, longitude: number, uncertaintyRadiusM: number): RawObservation {
  return {
    observation_id: `obs-${name}-adsb-${String(index).padStart(3, "0")}`,
    source_asset_id: "receiver-adsb-north",
    target_entity_id: "aircraft-n123ab",
    observed_at: observedAt,
    version: 1,
    json: {
      source: { type: "adsb", receiver_id: "receiver-adsb-north", latency_ms: 4000 },
      entity: {
        kind: "aircraft",
        icao24: "a1b2c3",
        callsign: "N123AB",
        registration: "N123AB",
        aircraft_type: "C172",
      },
      latest_telemetry: {
        observed_at: measuredAt,
        kind: "point",
        data: {
          latitude,
          longitude,
          altitude_m: 1280 + index * 8,
          ground_speed_mps: 58 + index,
          track_deg: 83 + index,
          uncertainty_radius_m: uncertaintyRadiusM,
        },
      },
    },
  };
}

function cameraObservation(name: string, index: number, observedAt: string, measuredAt: string, azimuthDeg: number, estimatedRangeM: number, rangeUncertaintyM: number): RawObservation {
  return {
    observation_id: `obs-${name}-camera-${String(index).padStart(3, "0")}`,
    source_asset_id: "camera-skywatch-01",
    observed_at: observedAt,
    version: 1,
    json: {
      source: { type: "camera", camera_id: "camera-skywatch-01", latency_ms: 180 },
      classification: { kind: "aircraft", confidence: 0.84 + index * 0.01 },
      latest_telemetry: {
        observed_at: measuredAt,
        kind: "line_of_bearing",
        data: {
          observer_latitude: 40.7128,
          observer_longitude: -74.006,
          observer_altitude_m: 18,
          azimuth_deg: azimuthDeg,
          elevation_deg: 12.5 + index * 0.2,
          angular_uncertainty_deg: 1.8,
          estimated_range_m: estimatedRangeM,
          range_uncertainty_m: rangeUncertaintyM,
        },
      },
    },
  };
}

function summaryForGeneratedPoint(observation: RawObservation, engine: string): ReplaySummary {
  return {
    checkpoint_observation_id: observation.observation_id,
    checkpoint_observed_at: observation.observed_at,
    engine,
    observation_count: 1,
    provenance_count: 1,
    track_update_count: 1,
    tick_count: 2,
    sim_duration_ms: 0,
  };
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

function seededRandom(seed: string): () => number {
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

function signedJitter(random: () => number, spread: number): number {
  return (random() * 2 - 1) * spread;
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
