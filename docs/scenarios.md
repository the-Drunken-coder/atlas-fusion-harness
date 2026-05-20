# Scenario Guide

Scenarios are folders under `scenarios/`. Each scenario contains observation
inputs and the expected summary used by `npm run check`.

## File Layout

For a scenario named `example`:

```
scenarios/example/
  observations.ndjson
  expected/
    summary.json
```

Generated output goes to `out/example/`.

`npm run check` requires `expected/summary.json` to exist inside the scenario
folder.

## Observation Shape

Each NDJSON line in `observations.ndjson` should match the current ATLAS2
fusion replay input:

```json
{
  "observation_id": "obs-point-001",
  "source_asset_id": "sensor-camera-1",
  "target_entity_id": "aircraft-alpha",
  "observed_at": "2026-01-01T00:07:00Z",
  "version": 1,
  "json": {
    "kind": "point",
    "position": {
      "lat": 42.3601,
      "lon": -71.0589,
      "alt_m": 1200
    }
  }
}
```

The top-level envelope is the replay input. The nested `json` object is the
Atlas observation payload being tested.

## Expected Summary Shape

The current check compares only `summary.json`. Expected summaries live at
`scenarios/<name>/expected/summary.json` and currently include:

```json
{
  "checkpoint_observation_id": "obs-point-001",
  "checkpoint_observed_at": "2026-01-01T00:07:00Z",
  "engine": "reference",
  "observation_count": 1,
  "provenance_count": 1,
  "track_update_count": 1
}
```

When an intended behavior change affects those counts or checkpoint fields,
update the matching expected summary in the same change.

## Adding a Scenario

1. Create `scenarios/<name>/observations.ndjson`.
2. Run `npm run build` and `node ./dist/cli.js run <name>`.
3. Inspect `out/<name>/summary.json`, `track-updates.ndjson`, and
   `provenance.ndjson`.
4. Add `scenarios/<name>/expected/summary.json` once the output represents the
   intended behavior.
5. Run `npm run check`.

## Modeling Guidance

Use scenarios to express sensor truth and uncertainty explicitly. For example,
an ADS-B plus camera case should put the ADS-B identity, stale position, and
latency in one observation stream and the camera's low-latency angular or point
measurement in another stream. The scenario should make it possible to judge
whether a fusion engine links those observations into the same track for the
right reasons.

Keep scenario data deterministic and small at first. Add complexity only when
the expected behavior can be stated clearly enough to test.
