"""Local tangent-plane conversions for lat/lon observations."""

from __future__ import annotations

import math

EARTH_RADIUS_M = 6371008.8


def latlon_to_xy(latitude: float, longitude: float, origin_lat: float, origin_lon: float) -> tuple[float, float]:
    lat_rad = math.radians(latitude)
    origin_lat_rad = math.radians(origin_lat)
    x = math.radians(longitude - origin_lon) * math.cos(origin_lat_rad) * EARTH_RADIUS_M
    y = math.radians(latitude - origin_lat) * EARTH_RADIUS_M
    return x, y


def xy_to_latlon(x: float, y: float, origin_lat: float, origin_lon: float) -> tuple[float, float]:
    origin_lat_rad = math.radians(origin_lat)
    latitude = origin_lat + math.degrees(y / EARTH_RADIUS_M)
    longitude = origin_lon + math.degrees(x / (EARTH_RADIUS_M * math.cos(origin_lat_rad)))
    return latitude, longitude

