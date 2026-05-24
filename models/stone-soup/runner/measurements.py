"""Build Stone Soup Detection objects from parsed Atlas measurements."""

from __future__ import annotations

import math

import numpy as np
from stonesoup.models.measurement.linear import LinearGaussian
from stonesoup.models.measurement.nonlinear import Cartesian2DToBearing, CartesianToElevationBearing
from stonesoup.types.angle import Bearing, Elevation
from stonesoup.types.array import CovarianceMatrix, StateVector
from stonesoup.types.detection import Detection

from .adapter import MeasurementKind, ParsedDetection
from .dem import DemSurface, sightline_direction


def _angular_variance_deg(sigma_deg: float) -> float:
    radians = math.radians(max(0.1, sigma_deg))
    return radians * radians


def build_detection(
    parsed: ParsedDetection,
    *,
    dem: DemSurface | None = None,
) -> Detection | None:
    if parsed.kind == MeasurementKind.CARTESIAN:
        variance = max(25.0, parsed.uncertainty_m) ** 2
        model = LinearGaussian(
            ndim_state=6,
            mapping=(0, 2, 4),
            noise_covar=CovarianceMatrix(np.diag([variance, variance, variance])),
        )
        detection = Detection(
            state_vector=StateVector([[parsed.x], [parsed.y], [parsed.z]]),
            timestamp=parsed.timestamp,
            measurement_model=model,
        )
    elif parsed.kind == MeasurementKind.BEARING_ELEVATION:
        noise = _angular_variance_deg(parsed.angular_uncertainty_deg)
        model = CartesianToElevationBearing(
            ndim_state=6,
            mapping=(0, 2, 4),
            noise_covar=CovarianceMatrix(np.diag([noise, noise])),
            translation_offset=StateVector([[parsed.sensor_x], [parsed.sensor_y], [parsed.sensor_z]]),
        )
        detection = Detection(
            state_vector=StateVector([
                [Elevation(math.radians(parsed.elevation_deg))],
                [Bearing(math.radians(parsed.azimuth_deg))],
            ]),
            timestamp=parsed.timestamp,
            measurement_model=model,
        )
    elif parsed.kind == MeasurementKind.BEARING_ONLY:
        noise = _angular_variance_deg(parsed.angular_uncertainty_deg)
        model = Cartesian2DToBearing(
            ndim_state=6,
            mapping=(0, 2),
            noise_covar=CovarianceMatrix([[noise]]),
            translation_offset=StateVector([[parsed.sensor_x], [parsed.sensor_y]]),
        )
        detection = Detection(
            state_vector=StateVector([[Bearing(math.radians(parsed.azimuth_deg))]]),
            timestamp=parsed.timestamp,
            measurement_model=model,
        )
    else:
        return None

    detection.metadata["atlas_observation_id"] = parsed.observation_id
    detection.metadata["atlas_parsed"] = parsed
    if dem is not None:
        detection.metadata["atlas_dem_seed"] = _dem_seed_position(parsed, dem)
    return detection


def _dem_seed_position(parsed: ParsedDetection, dem: DemSurface) -> tuple[float, float, float] | None:
    if parsed.kind == MeasurementKind.CARTESIAN:
        return parsed.x, parsed.y, dem.elevation_at_xy(parsed.x, parsed.y)
    if parsed.kind not in {MeasurementKind.BEARING_ELEVATION, MeasurementKind.BEARING_ONLY}:
        return None
    direction = sightline_direction(parsed.azimuth_deg, parsed.elevation_deg)
    if parsed.kind == MeasurementKind.BEARING_ONLY:
        direction = (direction[0], direction[1], 0.0)
    return dem.intersect_ray(
        parsed.sensor_x,
        parsed.sensor_y,
        parsed.sensor_z,
        direction[0],
        direction[1],
        direction[2],
    )
