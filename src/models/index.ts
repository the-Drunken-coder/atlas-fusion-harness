import { adsbCameraModel } from "./adsb-camera-model.js";
import { referenceModel } from "./reference-model.js";
import type { FusionModel } from "../harness/types.js";

const models = new Map<string, FusionModel>([
  [adsbCameraModel.name, adsbCameraModel],
  [referenceModel.name, referenceModel],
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
