import type { ScenarioManifest } from "../authoring.js";
import type { JSONValue } from "../types.js";
import type { RawObservation } from "../observation-builders.js";

export interface CatalogScenario {
  name: string;
  manifest: ScenarioManifest;
  observations: RawObservation[];
  scoring?: Record<string, JSONValue>;
  truth?: Record<string, JSONValue>;
  acceptModel?: string;
}
