# Fusion Models

Fusion models live under `models/` at the package root. Each model is a
subdirectory with a TypeScript entry (`index.ts`) that implements the harness
`FusionModel` contract from `src/harness/types.ts`.

Registered models are wired in `models/index.ts`.

## Built-in models

`reference` — projects each point `latest_telemetry` sighting into a
deterministic track update. Stateless per batch.

`adsb-camera` — accumulates ADS-B and camera observations by aircraft identity
across ticks, associates camera bearings by time and distance, and emits one
fused track per identity.

`stone-soup` — runs Stone Soup (Python) via subprocess. Converts Atlas
`latest_telemetry` point and bearing sightings into local ENU detections, then
uses a Kalman filter with nearest-neighbour association. Requires
`npm run models:install`. See `docs/stonesoup.md`.

## Model contract

Each model exposes:

- `name` — CLI `--model` value
- `version` — recorded in run summaries
- `createSession()` — returns a stateful session for stream replay
- `fuseBatch(observations)` — process observations arriving in one sim tick
- optional `close()` — release subprocess or external resources

## Adding a model

1. Create `models/<name>/index.ts` with `createSession()` / `fuseBatch()`.
2. Register the model in `models/index.ts`.
3. Run scenarios with `--model <name>` and use `scenario:accept` if you add
   checked goldens for that engine.

```sh
node ./dist/src/cli.js run my-scenario --model <name>
node ./dist/src/cli.js benchmark --model <name> --speed 0
```

Python-backed models can colocate a `runner/` package and `pyproject.toml` under
their folder (see `models/stone-soup/`).
