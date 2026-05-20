import type { JSONValue } from "../harness/types.js";

export function stable(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stable);
  }
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(object).sort()) {
      out[key] = stable(object[key]);
    }
    return out;
  }
  return value;
}

export function stableJSONString(value: JSONValue | object): string {
  return `${JSON.stringify(stable(value), null, 2)}\n`;
}

export function sameJSON(a: unknown, b: unknown): boolean {
  return JSON.stringify(stable(a)) === JSON.stringify(stable(b));
}
