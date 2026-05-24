import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);

export const packageRoot = findPackageRoot(path.dirname(__filename));
export const modelsDir = path.join(packageRoot, "models");
export const scenariosDir = path.join(packageRoot, "scenarios");
export const generatedDir = path.join(packageRoot, "generated");
export const outDir = path.join(packageRoot, "out");
export const generatedOutDir = path.join(outDir, "generated");

export function fusionModelDir(name: string): string {
  return path.join(modelsDir, name);
}

export function scenarioDir(name: string): string {
  return path.join(scenariosDir, name);
}

export function scenarioObservationsPath(name: string): string {
  return path.join(scenarioDir(name), "observations.ndjson");
}

export function scenarioManifestPath(name: string): string {
  return path.join(scenarioDir(name), "scenario.json");
}

export function scenarioExpectedSummaryPath(name: string): string {
  return path.join(scenarioDir(name), "expected", "summary.json");
}

export function scenarioOutputDir(id: string): string {
  return path.join(outDir, id);
}

export function generatedScenarioDir(family: string, seed: string, caseName: string): string {
  return path.join(generatedDir, family, seed, caseName);
}

export function generatedOutputScenarioDir(family: string, seed: string, caseName: string): string {
  return path.join(generatedOutDir, family, seed, caseName);
}

function findPackageRoot(start: string): string {
  let current = start;
  while (true) {
    const packagePath = path.join(current, "package.json");
    if (fs.existsSync(packagePath)) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      throw new Error(`could not find package root from ${start}`);
    }
    current = parent;
  }
}
