import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);

export const packageRoot = findPackageRoot(path.dirname(__filename));
export const scenariosDir = path.join(packageRoot, "scenarios");
export const outDir = path.join(packageRoot, "out");

export function scenarioDir(name: string): string {
  return path.join(scenariosDir, name);
}

export function scenarioObservationsPath(name: string): string {
  return path.join(scenarioDir(name), "observations.ndjson");
}

export function scenarioExpectedSummaryPath(name: string): string {
  return path.join(scenarioDir(name), "expected", "summary.json");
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
