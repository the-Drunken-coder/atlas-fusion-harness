import fs from "node:fs";
import path from "node:path";

import { generatedDir, scenarioObservationsPath, scenariosDir } from "../paths.js";
import { formatAtlasTime } from "../lib/time.js";
import type { JSONValue, ObservationRef, ScenarioObservation } from "./types.js";

interface RawObservation {
  observation_id?: unknown;
  source_asset_id?: unknown;
  target_entity_id?: unknown;
  observed_at?: unknown;
  arrival_at?: unknown;
  version?: unknown;
  json?: unknown;
}

export type ScenarioSource = "hand-authored" | "generated";

export interface ScenarioRef {
  id: string;
  dir: string;
  source: ScenarioSource;
}

export function listScenarios(): ScenarioRef[] {
  return [...listHandAuthoredScenarios(), ...discoverGeneratedScenarios()].sort((a, b) => a.id.localeCompare(b.id));
}

export function scenarioNames(rootDir = scenariosDir): string[] {
  if (rootDir !== scenariosDir) {
    return listFlatScenarioNames(rootDir);
  }
  return listScenarios().map((scenario) => scenario.id);
}

export function resolveScenario(id: string): ScenarioRef {
  const scenario = listScenarios().find((entry) => entry.id === id);
  if (!scenario) {
    throw new Error(`unknown scenario "${id}"; run list to see options`);
  }
  return scenario;
}

export function loadScenario(id: string): ScenarioObservation[] {
  const scenario = resolveScenario(id);
  return loadScenarioDir(scenario.dir);
}

export function loadScenarioDir(dir: string): ScenarioObservation[] {
  return loadScenarioFile(path.join(dir, "observations.ndjson"));
}

export function loadScenarioFile(file: string): ScenarioObservation[] {
  if (!fs.existsSync(file)) {
    throw new Error(`missing observations file ${file}`);
  }
  const lines = fs.readFileSync(file, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return lines.map((line, index) => {
    try {
      return normalizeObservation(JSON.parse(line));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`${file}:${index + 1}: ${message}`);
    }
  });
}

export function normalizeObservation(raw: RawObservation): ScenarioObservation {
  for (const field of ["observation_id", "source_asset_id", "observed_at", "version", "json"]) {
    const value = raw[field as keyof RawObservation];
    if (value === undefined || value === null || value === "") {
      throw new Error(`observation is missing required field ${field}`);
    }
  }
  const observedAt = new Date(String(raw.observed_at));
  if (Number.isNaN(observedAt.getTime())) {
    throw new Error(`invalid observed_at ${JSON.stringify(raw.observed_at)}`);
  }
  const version = Number(raw.version);
  if (!Number.isInteger(version)) {
    throw new Error(`invalid version ${JSON.stringify(raw.version)}`);
  }
  let arrivalAt: Date | undefined;
  if (raw.arrival_at !== undefined && raw.arrival_at !== null && raw.arrival_at !== "") {
    arrivalAt = new Date(String(raw.arrival_at));
    if (Number.isNaN(arrivalAt.getTime())) {
      throw new Error(`invalid arrival_at ${JSON.stringify(raw.arrival_at)}`);
    }
  }
  return {
    observationId: String(raw.observation_id),
    sourceAssetId: String(raw.source_asset_id),
    targetEntityId: raw.target_entity_id ? String(raw.target_entity_id) : "",
    observedAt,
    arrivalAt,
    version,
    json: raw.json as JSONValue,
  };
}

export function loadScenarioManifest(dir: string): Record<string, JSONValue> | null {
  const manifestPath = path.join(dir, "scenario.json");
  if (!fs.existsSync(manifestPath)) {
    return null;
  }
  const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as JSONValue;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`${manifestPath}: scenario.json must be an object`);
  }
  return parsed as Record<string, JSONValue>;
}

export function observationRef(obs: ScenarioObservation): ObservationRef {
  return {
    observation_id: obs.observationId,
    source_asset_id: obs.sourceAssetId,
    observed_at: formatAtlasTime(obs.observedAt),
    version: obs.version,
  };
}

function listHandAuthoredScenarios(): ScenarioRef[] {
  return listFlatScenarioNames(scenariosDir).map((name) => ({
    id: name,
    dir: path.join(scenariosDir, name),
    source: "hand-authored",
  }));
}

function discoverGeneratedScenarios(rootDir = generatedDir): ScenarioRef[] {
  if (!fs.existsSync(rootDir)) {
    return [];
  }
  const scenarios: ScenarioRef[] = [];
  for (const family of listDirectories(rootDir)) {
    const familyDir = path.join(rootDir, family);
    for (const seed of listDirectories(familyDir)) {
      const seedDir = path.join(familyDir, seed);
      for (const caseName of listDirectories(seedDir)) {
        const caseDir = path.join(seedDir, caseName);
        const observationsPath = path.join(caseDir, "observations.ndjson");
        if (!fs.existsSync(observationsPath)) {
          continue;
        }
        scenarios.push({
          id: `generated/${family}/${seed}/${caseName}`,
          dir: caseDir,
          source: "generated",
        });
      }
    }
  }
  return scenarios;
}

function listFlatScenarioNames(rootDir: string): string[] {
  if (!fs.existsSync(rootDir)) {
    return [];
  }
  return fs.readdirSync(rootDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => fs.existsSync(rootDir === scenariosDir ? scenarioObservationsPath(name) : path.join(rootDir, name, "observations.ndjson")))
    .sort();
}

function listDirectories(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}
