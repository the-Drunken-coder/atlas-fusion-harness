# Atlas Fusion Harness

Temporary standalone harness for offline data-fusion experiments against
Atlas-compatible contracts.

The harness is intentionally outside the ATLAS2 repo so scenarios, model
benchmarks, and experiment workflows can evolve without being constrained by the
Atlas service tree. It is self-contained for local model execution, checks, and
benchmarks. ATLAS2 remains the reference for current Atlas data contracts and
storage/service behavior.

## Start Here

- Read `AGENTS.md` before changing the harness.
- Read `docs/scenarios.md` before adding or changing scenario files.
- Read `docs/models.md` before adding or changing models.
- Read `docs/current-goals.md` for the current narrow project goals.
- Read `docs/benchmark-strategy.md` before adding large scenario sets or
  generators.
- Read `docs/inspiration.md` when looking for outside projects to study before
  designing a benchmark, generator, metric, or fusion-model change.
- Use `npm run check` as the default local verification command.

## Commands

```sh
npm run list
npm run models
npm run run-all
npm run check
npm run benchmark
npm test

npm run scenario:new -- my-case --template point --accept
npm run scenario:validate
npm run scenario:generate -- point-jitter --seed sample-a --count 3

npm run build
node ./dist/src/cli.js run point-basic
node ./dist/src/cli.js run adsb-camera-gap --model adsb-camera --speed 60
node ./dist/src/cli.js benchmark --iterations 100 --speed 0

npm run models:install          # Stone Soup (optional)
node ./dist/src/cli.js run point-basic --model stone-soup
```

Outputs are written under `out/` and ignored by git.

## Layout

```
src/
  cli.ts              CLI entrypoint
  paths.ts            package-root and scenario path helpers
  harness/            scenario loading, runtime, checks, benchmarks
  lib/                shared JSON and time helpers
  test/               node:test coverage
models/
  reference/          deterministic reference model
  adsb-camera/        ADS-B + camera fusion model
  stone-soup/         Stone Soup subprocess model (Python runner/)
scenarios/
  <name>/
    scenario.json
    observations.ndjson
    expected/
      summary.json
generated/
  <family>/<seed>/<case>/
    scenario.json
    config.json
    world.json
    truth.json
    scoring.json
    observations.ndjson
    expected/
      summary.json
      metrics.json
docs/                 contributor and agent documentation
out/                  generated replay outputs (gitignored)
dist/                 compiled JavaScript (gitignored)
```

Each scenario is a self-contained folder: input observations and expected
check outputs live together under `scenarios/<name>/`.

## Scenario Format

Each scenario stores observations in `scenarios/<name>/observations.ndjson`.
Each line is an Atlas-compatible observation input envelope:

- `observation_id`
- `source_asset_id`
- optional `target_entity_id`
- `observed_at`
- `version`
- `json` containing Atlas observation JSON

The current harness uses the local reference model. It projects point sightings
into deterministic track updates and ignores non-point sightings.

See `docs/scenarios.md` for the fuller scenario format and add/change workflow.

## Local Relationship To ATLAS2

This package does not run Atlas services. Use ATLAS2 docs and code as the
contract reference for observation inputs, track outputs, provenance shape, and
eventual integration points. Once a model or scenario result is ready, port the
proven behavior back into the Atlas side deliberately.

Useful ATLAS2 references:

- `../ATLAS2/docs/atlas-core/plans/observation-track-system.md`
- `../ATLAS2/docs/atlas-core/vertical-slice-2/SPEC.md`
- `../ATLAS2/docs/atlas-protocol/contracts/README.md`
