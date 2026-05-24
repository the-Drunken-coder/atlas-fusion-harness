import { createHash } from "node:crypto";

import { observationRef } from "../../src/harness/scenarios.js";
import { readPointTelemetry } from "../../src/harness/telemetry.js";
import { formatAtlasTime } from "../../src/lib/time.js";
import type { FusionModel, FusionSession, ModelResult, ScenarioObservation } from "../../src/harness/types.js";

export const referenceModel: FusionModel = {
  name: "reference",
  version: "v1",

  createSession(_options?) {
    return new ReferenceSession();
  },
};

class ReferenceSession implements FusionSession {
  fuseBatch(observations: ScenarioObservation[]): ModelResult {
    const trackUpdates = [];
    const provenance = [];

    for (const obs of observations) {
      const point = readPointTelemetry(obs.json);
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
        engine_name: referenceModel.name,
        inputs: [observationRef(obs)],
        json: {
          kind: "reference_point_projection",
        },
      });
    }

    return { trackUpdates, provenance };
  }
}

function referenceTrackId(observationId: ScenarioObservation["observationId"]): string {
  return `ref_track_${createHash("sha256").update(observationId).digest("hex").slice(0, 24)}`;
}
