# Fusion models

Each subdirectory is one harness fusion model. TypeScript models implement
`FusionModel` from `src/harness/types.ts` and are registered in `models/index.ts`.

| Model | Path | Notes |
|-------|------|-------|
| `reference` | `reference/` | Deterministic point projection |
| `adsb-camera` | `adsb-camera/` | ADS-B + camera association |
| `stone-soup` | `stone-soup/` | Python Stone Soup subprocess (`runner/`) |

## Stone Soup setup

```sh
npm run models:install
npm run models:stone-soup:check
```

Creates `models/stone-soup/.venv` (gitignored) and installs the editable package
(Stone Soup + the local `runner` module). The harness auto-uses that interpreter
when present. Override with `ATLAS_STONE_SOUP_PYTHON`, or install into your own
environment with `python3 -m pip install -e ./models/stone-soup`.

See `docs/stonesoup.md` for runtime details.
