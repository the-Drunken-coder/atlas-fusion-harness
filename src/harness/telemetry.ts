import type { JSONValue, ScenarioObservation } from "./types.js";

export type TelemetryKind = "point" | "line_of_bearing" | "area";

export interface TelemetryEnvelope {
  kind: TelemetryKind;
  observedAt: Date;
  data: Record<string, JSONValue>;
}

export function asRecord(value: JSONValue | undefined): Record<string, JSONValue> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}

export function asString(value: JSONValue | undefined): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

export function asNumber(value: JSONValue | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function readLatestTelemetry(json: JSONValue): TelemetryEnvelope | null {
  const root = asRecord(json);
  if (!root) {
    return null;
  }
  const telemetry = asRecord(root.latest_telemetry);
  if (!telemetry) {
    return null;
  }
  const kind = asString(telemetry.kind);
  if (kind !== "point" && kind !== "line_of_bearing" && kind !== "area") {
    return null;
  }
  const data = asRecord(telemetry.data);
  if (!data) {
    return null;
  }
  const observedAtRaw = asString(telemetry.observed_at);
  const observedAt = observedAtRaw ? new Date(observedAtRaw) : new Date(NaN);
  if (observedAtRaw && Number.isNaN(observedAt.getTime())) {
    throw new Error("latest_telemetry.observed_at must be RFC 3339");
  }
  return { kind, observedAt, data };
}

export function parseMeasurementTime(telemetry: TelemetryEnvelope, observation: ScenarioObservation): Date {
  if (!Number.isNaN(telemetry.observedAt.getTime())) {
    return telemetry.observedAt;
  }
  return observation.observedAt;
}

export interface PointTelemetry {
  latitude: number;
  longitude: number;
  altitudeM?: number;
  uncertaintyRadiusM?: number;
}

export function readPointTelemetry(json: JSONValue): PointTelemetry | null {
  const envelope = readLatestTelemetry(json);
  if (!envelope || envelope.kind !== "point") {
    return null;
  }
  const latitude = asNumber(envelope.data.latitude);
  const longitude = asNumber(envelope.data.longitude);
  if (latitude === undefined || longitude === undefined) {
    throw new Error("point telemetry requires numeric latitude and longitude");
  }
  return {
    latitude,
    longitude,
    altitudeM: asNumber(envelope.data.altitude_m),
    uncertaintyRadiusM: asNumber(envelope.data.uncertainty_radius_m),
  };
}
