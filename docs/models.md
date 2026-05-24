# Model Guide

Fusion models live under `src/models/`. A model exposes:

- `name`
- `version`
- `createSession()` → `{ fuseBatch(observations) }`

`fuseBatch` receives only the **current tick's** observation delta and returns
track updates and provenance for that tick. Stateful models accumulate context
across ticks inside the session.

The stream runner writes `out/<scenario>/track-updates.ndjson`,
`provenance.ndjson`, `stream-log.ndjson`, and `summary.json`.

## Current Models

`reference` — projects point `latest_telemetry` into one track per observation.
Ignores non-point telemetry. Mirrors the ATLAS2 reference engine shape.

`adsb-camera` — accumulates ADS-B and camera observations by aircraft identity
across ticks, associates camera bearings by time and distance, and emits one
fused track per identity.

Scenarios with `template: "adsb-camera"` or `model: "adsb-camera"` in
`scenario.json` use the ADS-B+camera model during `check` unless `--model`
overrides.

## Adding a Model

1. Add `src/models/<name>-model.ts` with `createSession()` / `fuseBatch()`.
2. Register in `src/models/index.ts`.
3. Run:

```sh
npm run build
node ./dist/cli.js run my-scenario --model <name>
node ./dist/cli.js benchmark --model <name> --speed 0
```

4. `npm run scenario:accept -- <scenario> --model <name>` when outputs are correct.

Parse telemetry via `src/harness/telemetry.ts` (`latest_telemetry`).

## Integration Back To ATLAS2

Port proven session behavior and contracts to ATLAS2 after harness scenarios pass.
ATLAS2 fusion already uses a tick + checkpoint loop; align `fuseBatch` semantics
with `core.Engine.Fuse`.
