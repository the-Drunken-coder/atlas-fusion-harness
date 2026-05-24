# Atlas Fusion Harness Agent Guidance

## Purpose

This folder is the standalone workbench for Atlas-compatible data-fusion
experiments. It is intentionally outside the ATLAS2 service repo so scenarios,
benchmarks, model comparison, and harness workflow can move faster than the
Atlas Core service architecture.

The harness is not the production fusion service. It replays scenarios as a
simulated observation stream (tick + checkpoint batches) and compares
deterministic outputs for offline scenarios.

## Relationship to ATLAS2

- This package owns scenario assets (inputs and expected outputs), benchmark
  scaffolding, model implementations, and experiment workflow.
- ATLAS2 owns storage, functions-layer data access, production service wiring,
  and the current Atlas-shaped contracts.
- Refer to ATLAS2 docs/code for contract truth, but keep runnable model tests
  and benchmarks in this package.
- Start with `../ATLAS2/docs/atlas-core/plans/observation-storage-redesign.md`
  for `latest_telemetry` and `../ATLAS2/docs/atlas-core/plans/observation-track-system.md`
  for track/provenance output expectations.
- Fusion models live under `models/`; Stone Soup is `models/stone-soup/` — see
  `docs/stonesoup.md` and `npm run models:install`.
- Do not copy Atlas Core storage, gRPC clients, Docker Compose, or production
  service wiring into this folder unless the owner explicitly asks for a
  reusable package boundary change.

## First Checks

Run these before and after meaningful edits:

```sh
npm run list
npm run check
npm test
npm run benchmark
```

`npm run check` runs every scenario through stream replay at max speed (`--speed 0`).
Outputs go under `out/`, which is ignored.

## Editing Rules

- Keep dev/prod harness code free of fake service mocks. Scenario fixtures and
  expected outputs are the test data.
- Add or update expected output files whenever a scenario's intended behavior
  changes.
- Keep scenario observation files as NDJSON under
  `scenarios/<name>/observations.ndjson`: one observation input JSON document
  per line.
- Keep expected summaries beside their scenario at
  `scenarios/<name>/expected/summary.json`.
- Preserve deterministic behavior. Offline benchmark comparisons should not
  depend on wall-clock time, network services, or local machine state.
- Prefer standard Node APIs until a dependency earns its keep.
- Keep Atlas data-shape changes grounded in the ATLAS2 contracts and replay
  command. If the harness needs a new field, verify ATLAS2 can read or produce
  that shape before treating it as canonical.

## Current Limitations

- The CLI is a small local npm package, not a published package yet.
- The current model is a deterministic reference model, not a production fusion
  model.
- `check` compares summary JSON and optional stream timeline rules. It does not
  yet diff full track-update or provenance payloads.
- Advanced multi-sensor simulations are expected to live here, but support for
  richer scoring, uncertainty metrics, and model plug-ins still needs to be
  designed.

## Good Next Additions

- Full-output golden comparisons for `track-updates.ndjson` and
  `provenance.ndjson`.
- A scenario schema validator for observation input files.
- Benchmark result metadata that records model name, Atlas commit, scenario
  set, and run timestamp.
- A plug-in boundary for running external fusion engines inside this package.
