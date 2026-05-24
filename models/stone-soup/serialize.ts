import type { ScenarioObservation } from "../../src/harness/types.js";
import { formatAtlasTime } from "../../src/lib/time.js";
import { observationArrivalAt } from "../../src/harness/checkpoint.js";

export interface WireObservation {
  observation_id: string;
  source_asset_id: string;
  target_entity_id: string;
  observed_at: string;
  arrival_at?: string;
  version: number;
  json: ScenarioObservation["json"];
}

export function toWireObservation(obs: ScenarioObservation): WireObservation {
  const wire: WireObservation = {
    observation_id: obs.observationId,
    source_asset_id: obs.sourceAssetId,
    target_entity_id: obs.targetEntityId,
    observed_at: formatAtlasTime(obs.observedAt),
    version: obs.version,
    json: obs.json,
  };
  if (obs.arrivalAt) {
    wire.arrival_at = formatAtlasTime(observationArrivalAt(obs));
  }
  return wire;
}

export function toWireObservations(observations: ScenarioObservation[]): WireObservation[] {
  return observations.map((obs) => toWireObservation(obs));
}
