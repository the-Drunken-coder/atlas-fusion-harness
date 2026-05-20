import assert from "node:assert/strict";
import test from "node:test";

import { checkAll, runScenario } from "../harness/runtime.js";

test("reference model produces expected point-basic summary", () => {
  const run = runScenario("point-basic");
  assert.deepEqual(run.summary, {
    checkpoint_observation_id: "obs-point-001",
    checkpoint_observed_at: "2026-01-01T00:07:00Z",
    engine: "reference",
    observation_count: 1,
    provenance_count: 1,
    track_update_count: 1,
  });
  assert.equal(run.result.trackUpdates.length, 1);
  assert.equal(run.result.provenance.length, 1);
});

test("all checked scenarios match expected summaries", () => {
  const results = checkAll();
  assert.ok(results.length > 0);
  assert.deepEqual(results.map((result) => result.ok), results.map(() => true));
});

test("adsb-camera model associates identity-rich ADS-B with camera bearings", () => {
  const run = runScenario("adsb-camera-aircraft", { model: "adsb-camera" });
  assert.equal(run.summary.engine, "adsb-camera");
  assert.equal(run.summary.observation_count, 4);
  assert.equal(run.summary.track_update_count, 1);
  assert.equal(run.summary.provenance_count, 1);

  const track = run.result.trackUpdates[0];
  assert.ok(track);
  assert.equal(track.track_id, "track_aircraft_c9bb2b925e025d92");
  const json = track.json as {
    components: {
      fusion_summary: { source_count: number };
      custom_adsb_camera_fusion: {
        adsb_observation_count: number;
        camera_observation_count: number;
        latest_camera_observation_id: string;
      };
    };
  };
  assert.equal(json.components.fusion_summary.source_count, 4);
  assert.equal(json.components.custom_adsb_camera_fusion.adsb_observation_count, 2);
  assert.equal(json.components.custom_adsb_camera_fusion.camera_observation_count, 2);
  assert.equal(json.components.custom_adsb_camera_fusion.latest_camera_observation_id, "obs-camera-skywatch-002");
});
