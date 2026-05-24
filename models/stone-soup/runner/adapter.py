"""Convert Atlas harness observation envelopes into parsed measurement records."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from enum import Enum
from typing import Any

from .geo import latlon_to_xy


class MeasurementKind(str, Enum):
    CARTESIAN = "cartesian"
    BEARING_ELEVATION = "bearing_elevation"
    BEARING_ONLY = "bearing_only"


@dataclass(frozen=True)
class HarnessObservation:
    observation_id: str
    source_asset_id: str
    target_entity_id: str
    observed_at: str
    arrival_at: str | None
    version: int
    json: dict[str, Any]


@dataclass(frozen=True)
class ParsedDetection:
    kind: MeasurementKind
    observation_id: str
    source_asset_id: str
    target_entity_id: str
    version: int
    observed_at: str
    timestamp: datetime
    # Cartesian target position in local ENU (meters).
    x: float = 0.0
    y: float = 0.0
    z: float = 0.0
    uncertainty_m: float = 25.0
    # Bearing sensor position in local ENU (meters).
    sensor_x: float = 0.0
    sensor_y: float = 0.0
    sensor_z: float = 0.0
    azimuth_deg: float = 0.0
    elevation_deg: float = 0.0
    angular_uncertainty_deg: float = 2.0


def parse_observation(raw: dict[str, Any]) -> HarnessObservation:
    for field in ("observation_id", "source_asset_id", "observed_at", "version", "json"):
        if field not in raw:
            raise ValueError(f"observation is missing required field {field}")
    payload = raw["json"]
    if not isinstance(payload, dict):
        raise ValueError("observation json must be an object")
    return HarnessObservation(
        observation_id=str(raw["observation_id"]),
        source_asset_id=str(raw["source_asset_id"]),
        target_entity_id=str(raw.get("target_entity_id") or ""),
        observed_at=str(raw["observed_at"]),
        arrival_at=str(raw["arrival_at"]) if raw.get("arrival_at") else None,
        version=int(raw["version"]),
        json=payload,
    )


def _parse_rfc3339(value: str) -> datetime:
    normalized = value.replace("Z", "+00:00")
    parsed = datetime.fromisoformat(normalized)
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _telemetry(payload: dict[str, Any]) -> dict[str, Any] | None:
    telemetry = payload.get("latest_telemetry")
    if isinstance(telemetry, dict):
        return telemetry
    return None


def _float(value: Any) -> float | None:
    return float(value) if isinstance(value, (int, float)) else None


def extract_origin_latlon(obs: HarnessObservation) -> tuple[float, float] | None:
    telemetry = _telemetry(obs.json)
    if telemetry is None:
        return None
    kind = telemetry.get("kind")
    data = telemetry.get("data")
    if not isinstance(data, dict):
        return None
    if kind == "point":
        latitude = data.get("latitude")
        longitude = data.get("longitude")
        if isinstance(latitude, (int, float)) and isinstance(longitude, (int, float)):
            return float(latitude), float(longitude)
    if kind == "line_of_bearing":
        observer_lat = data.get("observer_latitude")
        observer_lon = data.get("observer_longitude")
        if isinstance(observer_lat, (int, float)) and isinstance(observer_lon, (int, float)):
            return float(observer_lat), float(observer_lon)
    return None


def observation_to_detection(
    obs: HarnessObservation,
    origin_lat: float,
    origin_lon: float,
    *,
    default_ground_z: float = 0.0,
) -> ParsedDetection | None:
    telemetry = _telemetry(obs.json)
    if telemetry is None:
        return None

    kind = telemetry.get("kind")
    data = telemetry.get("data")
    if not isinstance(data, dict):
        return None

    measured_at = telemetry.get("observed_at") or obs.observed_at
    timestamp = _parse_rfc3339(str(measured_at))

    if kind == "point":
        latitude = _float(data.get("latitude"))
        longitude = _float(data.get("longitude"))
        if latitude is None or longitude is None:
            return None
        x, y = latlon_to_xy(latitude, longitude, origin_lat, origin_lon)
        altitude = _float(data.get("altitude_m"))
        z = altitude if altitude is not None else default_ground_z
        uncertainty = _float(data.get("uncertainty_radius_m"))
        uncertainty_m = uncertainty if uncertainty is not None else 25.0
        return ParsedDetection(
            kind=MeasurementKind.CARTESIAN,
            observation_id=obs.observation_id,
            source_asset_id=obs.source_asset_id,
            target_entity_id=obs.target_entity_id,
            version=obs.version,
            observed_at=obs.observed_at,
            timestamp=timestamp,
            x=x,
            y=y,
            z=z,
            uncertainty_m=uncertainty_m,
        )

    if kind == "line_of_bearing":
        observer_lat = _float(data.get("observer_latitude"))
        observer_lon = _float(data.get("observer_longitude"))
        azimuth_deg = _float(data.get("azimuth_deg"))
        if observer_lat is None or observer_lon is None or azimuth_deg is None:
            return None
        observer_altitude = _float(data.get("observer_altitude_m"))
        sensor_x, sensor_y = latlon_to_xy(observer_lat, observer_lon, origin_lat, origin_lon)
        sensor_z = observer_altitude if observer_altitude is not None else 0.0
        elevation_deg = _float(data.get("elevation_deg"))
        angular_uncertainty = _float(data.get("angular_uncertainty_deg"))
        angular_uncertainty_deg = angular_uncertainty if angular_uncertainty is not None else 2.0
        if elevation_deg is None:
            return ParsedDetection(
                kind=MeasurementKind.BEARING_ONLY,
                observation_id=obs.observation_id,
                source_asset_id=obs.source_asset_id,
                target_entity_id=obs.target_entity_id,
                version=obs.version,
                observed_at=obs.observed_at,
                timestamp=timestamp,
                sensor_x=sensor_x,
                sensor_y=sensor_y,
                sensor_z=sensor_z,
                azimuth_deg=azimuth_deg,
                angular_uncertainty_deg=angular_uncertainty_deg,
            )
        return ParsedDetection(
            kind=MeasurementKind.BEARING_ELEVATION,
            observation_id=obs.observation_id,
            source_asset_id=obs.source_asset_id,
            target_entity_id=obs.target_entity_id,
            version=obs.version,
            observed_at=obs.observed_at,
            timestamp=timestamp,
            sensor_x=sensor_x,
            sensor_y=sensor_y,
            sensor_z=sensor_z,
            azimuth_deg=azimuth_deg,
            elevation_deg=elevation_deg,
            angular_uncertainty_deg=angular_uncertainty_deg,
        )

    return None


def parse_batch(
    raw_observations: list[dict[str, Any]],
    origin_lat: float | None,
    origin_lon: float | None,
    *,
    default_ground_z: float = 0.0,
) -> tuple[list[ParsedDetection], float, float]:
    harness_obs = [parse_observation(raw) for raw in raw_observations]
    if origin_lat is None or origin_lon is None:
        for obs in harness_obs:
            origin = extract_origin_latlon(obs)
            if origin is not None:
                origin_lat, origin_lon = origin
                break
        if origin_lat is None or origin_lon is None:
            origin_lat, origin_lon = 0.0, 0.0

    parsed: list[ParsedDetection] = []
    for obs in harness_obs:
        detection = observation_to_detection(
            obs,
            origin_lat,
            origin_lon,
            default_ground_z=default_ground_z,
        )
        if detection is not None:
            parsed.append(detection)
    return parsed, origin_lat, origin_lon
