# Model Guide

Fusion models live under `src/models/`. A model is a small object with:

- `name`
- `version`
- `fuse(observations)`

`fuse` receives normalized scenario observations and returns:

- `trackUpdates`
- `provenance`

The runner writes those results to `out/<scenario>/track-updates.ndjson` and
`out/<scenario>/provenance.ndjson`, then writes `summary.json` for quick checks.

## Current Models

`src/models/reference-model.ts` is intentionally simple. It projects point
sightings into deterministic track updates and ignores non-point sightings.
That gives the harness a stable baseline for scenario and output plumbing.

Do not treat the reference model as the future production algorithm. Use it as
a known-good baseline while richer models are added beside it.

`src/models/adsb-camera-model.ts` is the first association model for the ADS-B
plus camera scenario. It groups ADS-B observations by aircraft identity,
projects camera line-of-bearing sightings with rough range into target
positions, gates candidate associations by time and distance, and emits one
fused track per aircraft identity.

## Adding a Model

1. Add `src/models/<name>-model.ts`.
2. Export a model object with `name`, `version`, and `fuse`.
3. Register it in `src/models/index.ts`.
4. Run it against existing scenarios:

```sh
npm run build
node ./dist/cli.js run-all --model <name>
node ./dist/cli.js benchmark --model <name>
```

5. Add or update expected outputs only when the model becomes the expected
   behavior for a scenario set.

## Integration Back To ATLAS2

Keep experiments self-contained here until the result is clear. When a model,
metric, or data shape is ready for Atlas, port the proven behavior back into
ATLAS2 deliberately and keep the Atlas-side change focused on production data
access, storage, and service integration.
