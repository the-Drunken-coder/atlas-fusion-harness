"""Scenario DEM assets for ground intersection (model-local, not harness logic)."""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class DemSurface:
    """Synthetic terrain for benchmark scenarios."""

    kind: str
    elevation_m: float = 0.0
    slope_east: float = 0.0
    slope_north: float = 0.0

    def elevation_at_xy(self, x_m: float, y_m: float) -> float:
        if self.kind == "constant":
            return self.elevation_m
        if self.kind == "plane":
            return self.elevation_m + self.slope_east * x_m + self.slope_north * y_m
        raise ValueError(f"unsupported DEM kind {self.kind!r}")

    def intersect_ray(
        self,
        origin_x: float,
        origin_y: float,
        origin_z: float,
        direction_x: float,
        direction_y: float,
        direction_z: float,
        *,
        max_range_m: float = 20_000.0,
        step_m: float = 2.0,
    ) -> tuple[float, float, float] | None:
        """Return ENU intersection of a sightline with the terrain surface."""
        norm = math.sqrt(direction_x**2 + direction_y**2 + direction_z**2)
        if norm <= 0.0:
            return None
        ux = direction_x / norm
        uy = direction_y / norm
        uz = direction_z / norm

        if self.kind in {"constant", "plane"}:
            if abs(uz) < 1e-9:
                return None
            # coarse march then refine for sloped planes
            distance = step_m
            while distance <= max_range_m:
                x = origin_x + ux * distance
                y = origin_y + uy * distance
                z = origin_z + uz * distance
                ground = self.elevation_at_xy(x, y)
                if z <= ground:
                    return x, y, ground
                distance += step_m
            return None

        raise ValueError(f"unsupported DEM kind {self.kind!r}")


def load_dem(scenario_dir: str | None) -> DemSurface | None:
    if not scenario_dir:
        return None
    path = Path(scenario_dir) / "dem.json"
    if not path.is_file():
        return None
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValueError("dem.json must be an object")
    kind = str(payload.get("kind", "constant"))
    elevation_m = float(payload.get("elevation_m", 0.0))
    slope_east = float(payload.get("slope_east", 0.0))
    slope_north = float(payload.get("slope_north", 0.0))
    return DemSurface(kind=kind, elevation_m=elevation_m, slope_east=slope_east, slope_north=slope_north)


def sightline_direction(azimuth_deg: float, elevation_deg: float) -> tuple[float, float, float]:
    """Navigation azimuth from north clockwise, elevation from horizontal."""
    azimuth = math.radians(azimuth_deg)
    elevation = math.radians(elevation_deg)
    horizontal = math.cos(elevation)
    east = horizontal * math.sin(azimuth)
    north = horizontal * math.cos(azimuth)
    up = math.sin(elevation)
    return east, north, up
