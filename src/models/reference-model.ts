import { createHash } from "node:crypto";

import { observationRef } from "../harness/scenarios.js";
import { formatAtlasTime } from "../lib/time.js";
import type { FusionModel, JSONValue, ScenarioObservation } from "../harness/types.js";

export const referenceModel: FusionModel = {
  name: "reference",
  version: "v1",

  fuse(observations) {
    const trackUpdates = [];
    const provenance = [];

    for (const obs of observations) {
      const point = pointSighting(obs.json);
      if (!point) {
        continue;
      }

      const trackId = referenceTrackId(obs.observationId);
      const provenanceObjectId = `fusion_prov_${trackId}`;
      const telemetry: {
        latitude: number;
        longitude: number;
        observed_at: string;
        uncertainty_radius_m?: number;
      } = {
        latitude: point.latitude,
        longitude: point.longitude,
        observed_at: formatAtlasTime(obs.observedAt),
      };
      if (point.uncertaintyRadiusM !== undefined) {
        telemetry.uncertainty_radius_m = point.uncertaintyRadiusM;
      }

      trackUpdates.push({
        track_id: trackId,
        provenance_object_id: provenanceObjectId,
        json: {
          components: {
            fusion_summary: {
              confidence: 1,
              observed_at: formatAtlasTime(obs.observedAt),
              provenance_object_id: provenanceObjectId,
              source_count: 1,
            },
            telemetry,
          },
          custom_reference_fusion: {
            observation_id: obs.observationId,
          },
        },
      });

      provenance.push({
        track_id: trackId,
        engine_name: this.name,
        inputs: [observationRef(obs)],
        json: {
          kind: "reference_point_projection",
        },
      });
    }

    return { trackUpdates, provenance };
  },
};

interface PointSighting {
  latitude: number;
  longitude: number;
  uncertaintyRadiusM?: number;
}

function pointSighting(json: JSONValue): PointSighting | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) {
    return null;
  }
  const sighting = json.latest_sighting;
  if (!sighting || typeof sighting !== "object" || Array.isArray(sighting)) {
    return null;
  }
  if (sighting?.kind !== "point") {
    return null;
  }
  const data = sighting.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("point sighting requires data");
  }
  if (typeof data.latitude !== "number" || typeof data.longitude !== "number") {
    throw new Error("point sighting requires numeric latitude and longitude");
  }
  const point: PointSighting = {
    latitude: data.latitude,
    longitude: data.longitude,
  };
  if (data.uncertainty_radius_m !== undefined) {
    if (typeof data.uncertainty_radius_m !== "number") {
      throw new Error("point sighting uncertainty_radius_m must be numeric");
    }
    point.uncertaintyRadiusM = data.uncertainty_radius_m;
  }
  return point;
}

function referenceTrackId(observationId: ScenarioObservation["observationId"]): string {
  return `ref_track_${createHash("sha256").update(observationId).digest("hex").slice(0, 24)}`;
}
