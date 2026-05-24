import fs from "node:fs";
import path from "node:path";

import { stableJSONString } from "../../lib/json.js";
import { generateAdsbCameraJitter } from "./adsb-camera-jitter.js";
import { generateBearingNoise } from "./bearing-noise.js";
import { generateClutterPoints } from "./clutter-points.js";
import { generateGapLength } from "./gap-length.js";
import { generateLatencySweep } from "./latency-sweep.js";
import { generateMultiTargetCount } from "./multi-target-count.js";
import { generateOcclusionBursts } from "./occlusion-bursts.js";
import { generatePointJitter } from "./point-jitter.js";
import { generatePointMotion } from "./point-motion.js";
import type { GeneratedCasePayload, GeneratorContext } from "./shared.js";
import {
  GENERATED_SAMPLE_LIMIT,
  placeholderMetrics,
  resolveGeneratedDir,
  seededRandom,
  writeGeneratedCase,
} from "./shared.js";

export { GENERATED_SAMPLE_LIMIT };

export const GENERATOR_FAMILIES = [
  "point-jitter",
  "point-motion",
  "bearing-noise",
  "adsb-camera-jitter",
  "latency-sweep",
  "gap-length",
  "multi-target-count",
  "occlusion-bursts",
  "clutter-points",
] as const;

export type GeneratorFamily = (typeof GENERATOR_FAMILIES)[number];

const GENERATORS: Record<GeneratorFamily, (ctx: GeneratorContext) => GeneratedCasePayload> = {
  "point-jitter": generatePointJitter,
  "point-motion": generatePointMotion,
  "bearing-noise": generateBearingNoise,
  "adsb-camera-jitter": generateAdsbCameraJitter,
  "latency-sweep": generateLatencySweep,
  "gap-length": generateGapLength,
  "multi-target-count": generateMultiTargetCount,
  "occlusion-bursts": generateOcclusionBursts,
  "clutter-points": generateClutterPoints,
};

export function defaultAcceptModel(family: GeneratorFamily): string {
  if (family === "adsb-camera-jitter" || family === "latency-sweep" || family === "gap-length" || family === "multi-target-count" || family === "bearing-noise") {
    return "adsb-camera";
  }
  return "reference";
}

export function generateFamilyScenarios(
  family: string,
  seed: string,
  count = 1,
  options: { sampleRoot?: string; bulkRoot?: string } = {},
): Array<{ name: string; directory: string; scenarioId: string; acceptModel: string }> {
  if (!(family in GENERATORS)) {
    throw new Error(`unknown generator family "${family}"; available families: ${GENERATOR_FAMILIES.join(", ")}`);
  }
  if (!Number.isInteger(count) || count <= 0) {
    throw new Error("--count requires a positive integer");
  }
  const generate = GENERATORS[family as GeneratorFamily];
  const random = seededRandom(`${family}:${seed}`);
  const generated = [];

  for (let index = 0; index < count; index++) {
    const caseName = `case-${String(index + 1).padStart(3, "0")}`;
    const name = `${family}-${seed}-${caseName}`;
    const targetDir = resolveGeneratedDir(family, seed, caseName, count, options.sampleRoot, options.bulkRoot);
    const ctx: GeneratorContext = {
      family,
      seed,
      caseName,
      name,
      targetDir,
      random,
      index,
    };
    const payload = generate(ctx);
    const acceptModel = payload.acceptModel || defaultAcceptModel(family as GeneratorFamily);
    if (acceptModel !== "reference") {
      payload.manifest.model = acceptModel;
    }
    writeGeneratedCase(targetDir, payload);
    writeJSON(path.join(targetDir, "expected", "metrics.json"), placeholderMetrics(String(payload.scoring.metric || family)));
    generated.push({
      name,
      directory: targetDir,
      scenarioId: `generated/${family}/${seed}/${caseName}`,
      acceptModel,
    });
  }

  return generated;
}

function writeJSON(file: string, value: object): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, stableJSONString(value));
}
