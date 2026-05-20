import fs from "node:fs";

import { scenarioObservationsPath, scenariosDir } from "../paths.js";
import { formatAtlasTime } from "../lib/time.js";
import type { JSONValue, ObservationRef, ScenarioObservation } from "./types.js";

interface RawObservation {
  observation_id?: unknown;
  source_asset_id?: unknown;
  target_entity_id?: unknown;
  observed_at?: unknown;
  version?: unknown;
  json?: unknown;
}

export function scenarioNames(): string[] {
  return fs.readdirSync(scenariosDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => fs.existsSync(scenarioObservationsPath(name)))
    .sort();
}

export function loadScenario(name: string): ScenarioObservation[] {
  const file = scenarioObservationsPath(name);
  if (!fs.existsSync(file)) {
    throw new Error(`unknown scenario "${name}"; run list to see options`);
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
  return {
    observationId: String(raw.observation_id),
    sourceAssetId: String(raw.source_asset_id),
    targetEntityId: raw.target_entity_id ? String(raw.target_entity_id) : "",
    observedAt,
    version,
    json: raw.json as JSONValue,
  };
}

export function observationRef(obs: ScenarioObservation): ObservationRef {
  return {
    observation_id: obs.observationId,
    source_asset_id: obs.sourceAssetId,
    observed_at: formatAtlasTime(obs.observedAt),
    version: obs.version,
  };
}
