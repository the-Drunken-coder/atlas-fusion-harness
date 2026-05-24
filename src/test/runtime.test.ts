import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { acceptScenario, generateScenarios, scaffoldScenario, validateScenarios } from "../harness/authoring.js";
import { observationArrivalAt } from "../harness/checkpoint.js";
import { benchmark, checkAll, runScenario } from "../harness/runtime.js";
import { runStreamReplay, readReplayConfig } from "../harness/stream-replay.js";
import { listScenarios, loadScenarioDir, scenarioNames } from "../harness/scenarios.js";
import { getModel } from "../models/index.js";
import { adsbCameraModel } from "../models/adsb-camera-model.js";
import type { ScenarioObservation } from "../harness/types.js";

test("reference model produces expected point-basic summary via stream replay", () => {
  const run = runScenario("point-basic");
  assert.deepEqual(run.summary, {
    checkpoint_observation_id: "obs-point-001",
    checkpoint_observed_at: "2026-01-01T00:07:00Z",
    engine: "reference",
    observation_count: 1,
    provenance_count: 1,
    track_update_count: 1,
    tick_count: 2,
    sim_duration_ms: 0,
  });
  assert.equal(run.result.trackUpdates.length, 1);
  assert.equal(run.streamLog.length, 2);
});

test("all checked scenarios match expected summaries and stream rules", () => {
  const results = checkAll();
  assert.ok(results.length > 0);
  assert.deepEqual(results.map((result) => result.ok), results.map(() => true));
});

test("adsb-camera model associates identity-rich ADS-B with camera bearings in stream mode", () => {
  const run = runScenario("adsb-camera-aircraft", { model: "adsb-camera" });
  assert.equal(run.summary.engine, "adsb-camera");
  assert.equal(run.summary.observation_count, 4);
  assert.equal(run.summary.track_update_count, 1);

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
  assert.equal(json.components.custom_adsb_camera_fusion.adsb_observation_count, 2);
  assert.equal(json.components.custom_adsb_camera_fusion.camera_observation_count, 2);
  assert.equal(json.components.custom_adsb_camera_fusion.latest_camera_observation_id, "obs-camera-skywatch-002");
});

test("adsb-camera session accumulates observations across ticks", () => {
  const observations = loadScenarioDir(path.join(process.cwd(), "scenarios/adsb-camera-aircraft"));
  const batchSession = adsbCameraModel.createSession();
  const batchResult = batchSession.fuseBatch(observations);
  const streamSession = adsbCameraModel.createSession();
  const streamResult = runStreamReplay(observations, streamSession, { tickMs: 1000, speed: 0 });
  const streamTrack = streamResult.trackUpdates.at(-1);
  const batchTrack = batchResult.trackUpdates[0];
  assert.ok(streamTrack && batchTrack);
  const streamTelemetry = (streamTrack.json as { components: { telemetry: { latitude: number; longitude: number } } }).components.telemetry;
  const batchTelemetry = (batchTrack.json as { components: { telemetry: { latitude: number; longitude: number } } }).components.telemetry;
  assert.equal(streamTelemetry.latitude, batchTelemetry.latitude);
  assert.equal(streamTelemetry.longitude, batchTelemetry.longitude);
});

test("stream replay delivers observations on arrival_at ticks", () => {
  withTempDir((root) => {
    const dir = path.join(root, "arrival-order");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "scenario.json"), JSON.stringify({
      name: "arrival-order",
      kind: "hand-authored",
      template: "point",
      description: "arrival ordering",
      artifacts: { observations: "observations.ndjson" },
      replay: { tick_ms: 1000, speed: 0 },
    }));
    fs.writeFileSync(path.join(dir, "observations.ndjson"), [
      JSON.stringify({
        observation_id: "obs-late-arrival",
        source_asset_id: "asset-alpha",
        observed_at: "2026-01-01T00:00:10Z",
        arrival_at: "2026-01-01T00:00:02Z",
        version: 1,
        json: {
          latest_telemetry: {
            observed_at: "2026-01-01T00:00:10Z",
            kind: "point",
            data: { latitude: 40.7, longitude: -74.0, uncertainty_radius_m: 10 },
          },
        },
      }),
    ].join("\n") + "\n");

    const observations = loadScenarioDir(dir);
    const batches: ScenarioObservation[][] = [];
    const session = getModel("reference").createSession();
    runStreamReplay(observations, {
      fuseBatch(batch) {
        batches.push(batch);
        return session.fuseBatch(batch);
      },
    }, readReplayConfig(dir));

    assert.equal(batches.length, 1);
    assert.equal(batches[0].length, 1);
    assert.equal(observationArrivalAt(batches[0][0]).toISOString(), "2026-01-01T00:00:02.000Z");
  });
});

test("speed 0 stream replay completes faster than simulated duration", () => {
  const run = runScenario("adsb-camera-gap", { model: "adsb-camera", speed: 0 });
  assert.ok(run.summary.sim_duration_ms >= 30000);
  assert.ok(run.durationMs < run.summary.sim_duration_ms);
});

test("scenario scaffolding creates each starter template", () => {
  withTempDir((root) => {
    for (const template of ["point", "bearing", "adsb-camera"] as const) {
      const name = `new-${template}`;
      scaffoldScenario(name, { template, rootDir: root });
      acceptScenario(name, { rootDir: root, outputRoot: path.join(root, "out") });
      assert.ok(fs.existsSync(path.join(root, name, "scenario.json")));
      assert.ok(fs.existsSync(path.join(root, name, "observations.ndjson")));
      assert.deepEqual(validateScenarios(name, root), []);
    }
  });
});

test("scenario scaffolding rejects duplicates without force", () => {
  withTempDir((root) => {
    scaffoldScenario("duplicate-case", { template: "point", rootDir: root });
    assert.throws(() => scaffoldScenario("duplicate-case", { template: "point", rootDir: root }), /already exists/);
    assert.doesNotThrow(() => scaffoldScenario("duplicate-case", { template: "point", force: true, rootDir: root }));
  });
});

test("scenario accept writes expected summary and stream rules", () => {
  withTempDir((root) => {
    const outputRoot = path.join(root, "out");
    scaffoldScenario("accept-case", { template: "point", rootDir: root });
    const summary = acceptScenario("accept-case", { rootDir: root, outputRoot });
    assert.deepEqual(summary, JSON.parse(fs.readFileSync(path.join(root, "accept-case", "expected", "summary.json"), "utf8")));
    assert.ok(fs.existsSync(path.join(root, "accept-case", "expected", "stream.json")));
    assert.equal(summary.engine, "reference");
    assert.equal(summary.track_update_count, 1);
  });
});

test("scenario validation catches bad NDJSON and stale payload shape", () => {
  withTempDir((root) => {
    const dir = path.join(root, "bad-case");
    fs.mkdirSync(path.join(dir, "expected"), { recursive: true });
    fs.writeFileSync(path.join(dir, "expected", "summary.json"), "{}\n");
    fs.writeFileSync(path.join(dir, "observations.ndjson"), [
      "{\"observation_id\":\"bad-json\"",
      JSON.stringify({
        observation_id: "obs-stale-001",
        source_asset_id: "asset-alpha",
        observed_at: "2026-01-01T00:00:00Z",
        version: 1,
        json: {
          kind: "point",
          position: { lat: 1, lon: 2 },
        },
      }),
    ].join("\n"));

    const issues = validateScenarios("bad-case", root).map((issue) => issue.message);
    assert.ok(issues.some((message) => message.includes("Expected ',' or '}'")));
    assert.ok(issues.some((message) => message.includes("stale top-level kind/position")));
  });
});

test("scenario validation rejects deprecated latest_sighting", () => {
  withTempDir((root) => {
    const dir = path.join(root, "deprecated-case");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "observations.ndjson"), JSON.stringify({
      observation_id: "obs-old-001",
      source_asset_id: "asset-alpha",
      observed_at: "2026-01-01T00:00:00Z",
      version: 1,
      json: {
        latest_sighting: {
          observed_at: "2026-01-01T00:00:00Z",
          kind: "point",
          data: { latitude: 1, longitude: 2 },
        },
      },
    }) + "\n");
    const issues = validateScenarios("deprecated-case", root);
    assert.ok(issues.some((issue) => issue.message.includes("latest_sighting")));
  });
});

test("scenario discovery includes legacy and manifest-backed scenarios", () => {
  withTempDir((root) => {
    fs.mkdirSync(path.join(root, "legacy"), { recursive: true });
    fs.writeFileSync(path.join(root, "legacy", "observations.ndjson"), "\n");
    scaffoldScenario("manifest-backed", { template: "point", rootDir: root });
    assert.deepEqual(scenarioNames(root), ["legacy", "manifest-backed"]);
  });
});

test("scenario discovery includes generated samples", () => {
  const ids = listScenarios().map((scenario) => scenario.id);
  assert.ok(ids.includes("point-basic"));
  assert.ok(ids.includes("adsb-camera-gap"));
  assert.ok(ids.some((id) => id.startsWith("generated/point-jitter/")));
});

test("benchmark runs every model across hand-authored and generated scenarios", () => {
  const results = benchmark({ iterations: 1, speed: 0 });
  const models = new Set(results.map((result) => result.model));
  assert.deepEqual([...models].sort(), ["adsb-camera", "reference"]);
  assert.ok(results.some((result) => result.scenario.startsWith("generated/")));
  assert.ok(results.some((result) => result.scenario === "point-basic"));
});

test("point-jitter generation is deterministic for the same seed and count", () => {
  withTempDir((root) => {
    const sampleRoot = path.join(root, "generated");
    const first = generateScenarios("point-jitter", "seed-a", 2, { sampleRoot });
    const firstObservation = fs.readFileSync(path.join(first[0].directory, "observations.ndjson"), "utf8");
    fs.rmSync(sampleRoot, { recursive: true, force: true });
    const second = generateScenarios("point-jitter", "seed-a", 2, { sampleRoot });
    const secondObservation = fs.readFileSync(path.join(second[0].directory, "observations.ndjson"), "utf8");
    assert.equal(firstObservation, secondObservation);
  });
});

function withTempDir(fn: (dir: string) => void): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-fusion-harness-"));
  try {
    fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
