import fs from "node:fs";
import path from "node:path";

import { scenariosDir } from "../../paths.js";
import { stableJSONString } from "../../lib/json.js";
import { acceptScenario } from "../authoring.js";
import { GENERATOR_FAMILIES, generateFamilyScenarios } from "../generators/index.js";
import { handAuthoredScenarios } from "./hand-authored.js";
import { longRunningScenarios } from "./long-running.js";
import type { CatalogScenario } from "./types.js";

export interface InstallCatalogOptions {
  force?: boolean;
  accept?: boolean;
  generatedSeed?: string;
  generatedCount?: number;
}

export async function installScenarioCatalog(options: InstallCatalogOptions = {}): Promise<void> {
  const catalog = [...handAuthoredScenarios(), ...longRunningScenarios()];
  for (const scenario of catalog) {
    writeCatalogScenario(scenariosDir, scenario, options.force);
    if (options.accept !== false) {
      await acceptScenario(scenario.name, { model: scenario.acceptModel });
    }
  }

  const seed = options.generatedSeed || "sample-a";
  const count = options.generatedCount ?? 3;
  for (const family of GENERATOR_FAMILIES) {
    const generated = generateFamilyScenarios(family, seed, count);
    if (options.accept === false) {
      continue;
    }
    for (const entry of generated) {
      await acceptScenario(entry.scenarioId, { model: entry.acceptModel });
    }
  }
}

function writeCatalogScenario(rootDir: string, scenario: CatalogScenario, force = false): void {
  const targetDir = path.join(rootDir, scenario.name);
  if (fs.existsSync(targetDir) && !force) {
    throw new Error(`scenario "${scenario.name}" already exists; pass force to replace`);
  }
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(targetDir, "expected"), { recursive: true });
  fs.writeFileSync(path.join(targetDir, "scenario.json"), stableJSONString(scenario.manifest));
  fs.writeFileSync(
    path.join(targetDir, "observations.ndjson"),
    scenario.observations.map((obs) => JSON.stringify(obs)).join("\n") + "\n",
  );
  if (scenario.scoring) {
    fs.writeFileSync(path.join(targetDir, "scoring.json"), stableJSONString(scenario.scoring));
  }
  if (scenario.truth) {
    fs.writeFileSync(path.join(targetDir, "truth.json"), stableJSONString(scenario.truth));
  }
}
