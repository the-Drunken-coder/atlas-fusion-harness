import { adsbCameraModel } from "./adsb-camera/index.js";
import { referenceModel } from "./reference/index.js";
import { stoneSoupModel } from "./stone-soup/index.js";
import type { FusionModel } from "../src/harness/types.js";

const models = new Map<string, FusionModel>([
  [adsbCameraModel.name, adsbCameraModel],
  [referenceModel.name, referenceModel],
  [stoneSoupModel.name, stoneSoupModel],
]);

export function modelNames(): string[] {
  return [...models.keys()].sort();
}

export function getModel(name = "reference"): FusionModel {
  const model = models.get(name);
  if (!model) {
    throw new Error(`unknown model "${name}"; available models: ${modelNames().join(", ")}`);
  }
  return model;
}
