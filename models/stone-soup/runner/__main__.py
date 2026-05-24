"""JSON-lines subprocess protocol for the Atlas fusion harness."""

from __future__ import annotations

import json
import sys
from typing import Any

from .tracker_session import TrackerSession


def _respond(payload: dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(payload, separators=(",", ":")) + "\n")
    sys.stdout.flush()


def _handle_init(message: dict[str, Any]) -> dict[str, Any]:
    scenario_dir = message.get("scenario_dir")
    return {
        "ok": True,
        "session": True,
        "scenario_dir": scenario_dir,
        "dem_loaded": bool(scenario_dir),
    }


def _handle_shutdown(session: TrackerSession | None) -> dict[str, Any]:
    return {"ok": True}


def main() -> int:
    session: TrackerSession | None = None
    for line in sys.stdin:
        trimmed = line.strip()
        if not trimmed:
            continue
        try:
            message = json.loads(trimmed)
        except json.JSONDecodeError as err:
            _respond({"ok": False, "error": f"invalid json: {err}"})
            continue

        cmd = message.get("cmd")
        if cmd == "init":
            scenario_dir = message.get("scenario_dir")
            session = TrackerSession(str(scenario_dir) if scenario_dir else None)
            _respond(_handle_init(message))
            continue
        if cmd == "shutdown":
            session = None
            _respond(_handle_shutdown(session))
            continue
        if cmd == "fuse_batch":
            if session is None:
                scenario_dir = message.get("scenario_dir")
                session = TrackerSession(str(scenario_dir) if scenario_dir else None)
            observations = message.get("observations")
            if not isinstance(observations, list):
                _respond({"ok": False, "error": "fuse_batch requires observations array"})
                continue
            try:
                result = session.fuse_batch(observations)
                _respond({"ok": True, **result})
            except Exception as err:  # noqa: BLE001 - surface to harness
                _respond({"ok": False, "error": str(err)})
            continue

        _respond({"ok": False, "error": f"unknown cmd {cmd!r}"})

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
