import { formatAtlasTime } from "../lib/time.js";
import type { Checkpoint, ScenarioObservation } from "./types.js";

export interface StreamCheckpoint {
  updatedAt: Date;
  observationId: string;
  version: number;
}

export function zeroCheckpoint(): StreamCheckpoint {
  return { updatedAt: new Date(0), observationId: "", version: 0 };
}

export function observationArrivalAt(obs: ScenarioObservation): Date {
  return obs.arrivalAt ?? obs.observedAt;
}

export function afterCheckpoint(obs: ScenarioObservation, checkpoint: StreamCheckpoint): boolean {
  const arrival = observationArrivalAt(obs);
  if (checkpoint.updatedAt.getTime() === 0 && !checkpoint.observationId) {
    return true;
  }
  if (arrival > checkpoint.updatedAt) {
    return true;
  }
  if (arrival < checkpoint.updatedAt) {
    return false;
  }
  if (obs.observationId > checkpoint.observationId) {
    return true;
  }
  if (obs.observationId < checkpoint.observationId) {
    return false;
  }
  return obs.version > checkpoint.version;
}

export function nextCheckpoint(observations: ScenarioObservation[], current: StreamCheckpoint): StreamCheckpoint {
  let next = { ...current };
  for (const obs of observations) {
    const arrival = observationArrivalAt(obs);
    if (
      arrival > next.updatedAt ||
      (arrival.getTime() === next.updatedAt.getTime() && obs.observationId > next.observationId) ||
      (arrival.getTime() === next.updatedAt.getTime() && obs.observationId === next.observationId && obs.version > next.version)
    ) {
      next = { updatedAt: arrival, observationId: obs.observationId, version: obs.version };
    }
  }
  return next;
}

export function checkpointToReplay(checkpoint: StreamCheckpoint | null): Checkpoint | null {
  if (!checkpoint || (checkpoint.updatedAt.getTime() === 0 && !checkpoint.observationId)) {
    return null;
  }
  return {
    observation_id: checkpoint.observationId,
    observed_at: formatAtlasTime(checkpoint.updatedAt),
  };
}

export function compareObservationsForReplay(a: ScenarioObservation, b: ScenarioObservation): number {
  const arrivalA = observationArrivalAt(a).getTime();
  const arrivalB = observationArrivalAt(b).getTime();
  if (arrivalA !== arrivalB) {
    return arrivalA - arrivalB;
  }
  const byId = a.observationId.localeCompare(b.observationId);
  if (byId !== 0) {
    return byId;
  }
  return a.version - b.version;
}
