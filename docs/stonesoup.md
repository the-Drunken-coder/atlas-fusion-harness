# Stone Soup Model

The harness can run [Stone Soup](https://github.com/dstl/Stone-Soup) as a fusion
model named `stone-soup`. The model lives under `models/stone-soup/` with a
TypeScript session wrapper and a Python `runner/` package.

## Setup

```sh
npm run models:install
npm run models:stone-soup:check
```

`models:install` creates `models/stone-soup/.venv` and installs the editable
package (Stone Soup + `runner`). The harness uses that interpreter automatically.

Alternatively install into your own Python 3.11+ env with
`python3 -m pip install -e ./models/stone-soup`, or set `ATLAS_STONE_SOUP_PYTHON`.

## Run

```sh
node ./dist/src/cli.js run point-basic --model stone-soup
node ./dist/src/cli.js run drone-ground-spot --model stone-soup
```

`check` and `benchmark` include `stone-soup` when no `--model` filter is set.
Golden summaries for `stone-soup` are not checked in by default because track
counts differ from the reference model.

## Architecture

```text
observations.ndjson
  -> stream replay (TypeScript, src/harness/)
  -> models/stone-soup session (client.ts)
  -> JSON-lines subprocess (python -m runner)
  -> runner/adapter.py: latest_telemetry -> parsed measurement records
  -> runner/measurements.py: native Stone Soup Detection + measurement models
  -> Stone Soup Extended Kalman + nearest-neighbour association
  -> track_updates + provenance (Atlas-shaped JSON)
```

The harness passes `scenarioDir` on session init so the model can load optional
scenario assets (for example `dem.json`). DEM handling lives entirely under
`models/stone-soup/runner/`, not in harness fusion logic.

### Adapter rules

| Atlas `latest_telemetry.kind` | Stone Soup input |
|-------------------------------|------------------|
| `point` | `LinearGaussian` on target `(x, y, z)` in local ENU |
| `line_of_bearing` with `elevation_deg` | `CartesianToElevationBearing` (native bearing + elevation, no range) |
| `line_of_bearing` without elevation | `Cartesian2DToBearing` (native bearing-only) |

`estimated_range_m` is **not** used. Computer-vision range hints are ignored by
this model; use `adsb-camera` or another model when range-based projection is
intentional.

### Scenario DEM (`dem.json`)

Optional file beside `scenario.json`:

```json
{
  "kind": "constant",
  "elevation_m": 10
}
```

Supported kinds:

- `constant` — flat ground at `elevation_m` (ENU meters)
- `plane` — `elevation_m + slope_east * x + slope_north * y`

When present, the model uses DEM to seed bearing-only track initiation (ray–ground
intersection). Production deployments can replace synthetic DEM with fetched tiles
inside the same model module.

### Session protocol

The Python runner speaks newline-delimited JSON on stdin/stdout:

- `{"cmd":"init","scenario_dir":"/path/to/scenario"}` (optional)
- `{"cmd":"fuse_batch","observations":[...]}`
- `{"cmd":"shutdown"}`

`models/stone-soup/client.ts` keeps one subprocess alive per `createSession()` so
tracker state persists across stream ticks.

## Files

| Path | Role |
|------|------|
| `models/stone-soup/runner/adapter.py` | Atlas observation → parsed measurements |
| `models/stone-soup/runner/measurements.py` | Parsed measurements → Stone Soup `Detection` |
| `models/stone-soup/runner/dem.py` | Scenario DEM load + ray intersection |
| `models/stone-soup/runner/tracker_session.py` | Stateful Stone Soup tracker |
| `models/stone-soup/runner/__main__.py` | Subprocess entrypoint |
| `models/stone-soup/serialize.ts` | TS observation wire format |
| `models/stone-soup/client.ts` | Subprocess client |
| `models/stone-soup/index.ts` | Harness `FusionModel` registration |
| `models/stone-soup/pyproject.toml` | Python dependencies |
