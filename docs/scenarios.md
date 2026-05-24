# Scenario Guide

Scenarios are folders under `scenarios/` (or `generated/`). Each scenario contains
a manifest, observation inputs, and expected outputs used by `npm run check`.

Use the CLI for the common path:

```sh
npm run scenario:new -- my-case --template point --accept
npm run scenario:validate
npm run check
```

## File Layout

For a scenario named `example`:

```
scenarios/example/
  scenario.json
  observations.ndjson
  expected/
    summary.json
    stream.json
```

Run output goes to `out/<scenario-id>/`, including `stream-log.ndjson` per tick.

`scenario.json` is intentionally loose. Required fields:

- `name`
- `kind`
- `template`
- `description`
- `artifacts`

Common optional fields:

- `replay`: `{ "tick_ms": 1000, "speed": 0 }` for stream replay pacing
- `model`: fusion model name (`adsb-camera` scenarios default to this template)
- `generator`, `tags`, `notes`, `world`, `truth`, `scoring`

## Stream Replay

The harness runs **stream-only**: observations are replayed in arrival-time order
on a simulated clock (`replay.tick_ms`, default 1 second). Each tick delivers a
batch to `session.fuseBatch()`, mirroring Atlas fusion's poll loop.

CLI overrides:

```sh
node ./dist/src/cli.js run adsb-camera-gap --model adsb-camera --speed 60 --tick-ms 1000
node ./dist/src/cli.js check --speed 0
```

- `--speed 0` (default for `check` and `benchmark`): no wall-clock wait
- `--speed 60`: one simulated hour in about one wall-clock minute
- `--tick-ms`: override manifest `replay.tick_ms`

Optional top-level `arrival_at` on each NDJSON line models delayed or out-of-order
ingest. It defaults to `observed_at`.

## Observation Shape

Each NDJSON line matches the Atlas fusion replay input envelope. Payloads use
`json.latest_telemetry` (not deprecated `latest_sighting`):

```json
{
  "observation_id": "obs-point-001",
  "source_asset_id": "sensor-camera-1",
  "target_entity_id": "aircraft-alpha",
  "observed_at": "2026-01-01T00:07:00Z",
  "version": 1,
  "json": {
    "latest_telemetry": {
      "observed_at": "2026-01-01T00:07:00Z",
      "kind": "point",
      "data": {
        "latitude": 40.7135,
        "longitude": -74.0055,
        "uncertainty_radius_m": 25
      }
    }
  }
}
```

## Expected Outputs

`expected/summary.json` — final replay summary:

```json
{
  "checkpoint_observation_id": "obs-point-001",
  "checkpoint_observed_at": "2026-01-01T00:07:00Z",
  "engine": "reference",
  "observation_count": 1,
  "provenance_count": 1,
  "track_update_count": 1,
  "tick_count": 2,
  "sim_duration_ms": 0
}
```

`expected/stream.json` — optional timeline rules (also expressible in `scoring.json`):

```json
{
  "min_track_count_at_end": 1,
  "max_track_count": 1,
  "must_remain_tracked_after_gap": true
}
```

`npm run check` compares summary JSON and stream rules when present.

## Adding A Scenario

```sh
npm run scenario:new -- my-case --template point --accept
npm run scenario:validate -- my-case
npm run check
```

Templates: `point`, `bearing`, `adsb-camera`.

Hand-authored catalog scenarios (install with `npm run scenario:install`):

`bearing-only`, `bearing-triangulation`, `point-duplicate`, `point-split-identity`,
`adsb-only`, `camera-only-dark`, `adsb-late-arrival`, `adsb-identity-handoff`,
`two-aircraft-crossing`, `coasting-after-dropout`, `mixed-point-bearing-linked`,
`patrol-30min`, `merge-window`, `parallel-approaches`, `ghost-after-exit`,
`version-correction-stream`

## Generated Samples

Generator families:

`point-jitter`, `point-motion`, `bearing-noise`, `adsb-camera-jitter`,
`latency-sweep`, `gap-length`, `multi-target-count`, `occlusion-bursts`,
`clutter-points`

```sh
npm run scenario:generate -- point-jitter --seed sample-a --count 3
npm run scenario:install
```

`scenario:install` writes the full hand-authored catalog, long-running scenarios,
and sample-a generated cases (3 per family), then accepts expected outputs.

## Modeling Guidance

Express sensor truth in telemetry envelopes. For ADS-B plus camera, use separate
observation streams with identity on ADS-B and bearing telemetry on camera. Stream
replay verifies the model maintains tracks through gaps and late arrivals—see
`scenarios/adsb-camera-gap/`.
