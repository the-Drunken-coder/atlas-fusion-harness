import fs from "node:fs";
import path from "node:path";
import type { TestContext } from "node:test";

import { stoneSoupIsInstalled } from "../../models/stone-soup/client.js";

const venvPython = path.join(process.cwd(), "models/stone-soup/.venv/bin/python");

export function stoneSoupReady(): boolean {
  return stoneSoupIsInstalled() && fs.existsSync(venvPython);
}

/** Skip the current test when the Stone Soup venv is not installed. */
export function skipUnlessStoneSoup(t: TestContext): boolean {
  if (!stoneSoupIsInstalled()) {
    t.skip("stone-soup model files missing");
    return false;
  }
  if (!fs.existsSync(venvPython)) {
    t.skip("stone-soup not installed; run npm run models:install");
    return false;
  }
  return true;
}

/** Point the harness at the project venv Python for Stone Soup subprocesses. */
export function useStoneSoupPython(): void {
  process.env.ATLAS_STONE_SOUP_PYTHON = venvPython;
}

export function clearStoneSoupPython(): void {
  delete process.env.ATLAS_STONE_SOUP_PYTHON;
}
