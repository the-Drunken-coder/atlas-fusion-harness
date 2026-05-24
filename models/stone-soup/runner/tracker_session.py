"""Stateful Stone Soup multi-target tracker for harness stream batches."""

from __future__ import annotations

import hashlib
import math
from collections import defaultdict
from datetime import datetime
from typing import Any

import numpy as np

from stonesoup.dataassociator.neighbour import NearestNeighbour
from stonesoup.deleter.time import UpdateTimeStepsDeleter
from stonesoup.hypothesiser.distance import DistanceHypothesiser
from stonesoup.measures import Mahalanobis
from stonesoup.models.measurement.linear import LinearGaussian
from stonesoup.models.transition.linear import CombinedLinearGaussianTransitionModel, ConstantVelocity
from stonesoup.predictor.kalman import KalmanPredictor
from stonesoup.types.array import CovarianceMatrix, StateVector
from stonesoup.types.detection import Detection, MissedDetection
from stonesoup.types.hypothesis import SingleHypothesis
from stonesoup.types.state import GaussianState
from stonesoup.types.track import Track
from stonesoup.updater.kalman import ExtendedKalmanUpdater

from .adapter import MeasurementKind, ParsedDetection, parse_batch
from .dem import load_dem, sightline_direction
from .geo import xy_to_latlon
from .measurements import build_detection


class TrackerSession:
    def __init__(self, scenario_dir: str | None = None) -> None:
        self._scenario_dir = scenario_dir
        self._dem = load_dem(scenario_dir)
        self._default_ground_z = self._dem.elevation_m if self._dem else 0.0
        self._origin_lat: float | None = None
        self._origin_lon: float | None = None
        self._tracks: set[Track] = set()
        self._track_keys: dict[int, str] = {}
        self._track_inputs: dict[str, list[dict[str, Any]]] = defaultdict(list)

        transition_model = CombinedLinearGaussianTransitionModel(
            [ConstantVelocity(0.5), ConstantVelocity(0.5), ConstantVelocity(0.5)],
        )
        self._predictor = KalmanPredictor(transition_model)
        default_measurement_model = LinearGaussian(
            ndim_state=6,
            mapping=(0, 2, 4),
            noise_covar=np.diag([25.0, 25.0, 25.0]),
        )
        self._updater = ExtendedKalmanUpdater(default_measurement_model)
        hypothesiser = DistanceHypothesiser(
            self._predictor,
            self._updater,
            measure=Mahalanobis(),
            missed_distance=12,
        )
        self._associator = NearestNeighbour(hypothesiser)
        self._deleter = UpdateTimeStepsDeleter(time_steps_since_update=8)

    def fuse_batch(self, raw_observations: list[dict[str, Any]]) -> dict[str, Any]:
        parsed, self._origin_lat, self._origin_lon = parse_batch(
            raw_observations,
            self._origin_lat,
            self._origin_lon,
            default_ground_z=self._default_ground_z,
        )
        if not parsed:
            return {"track_updates": [], "provenance": []}

        by_time: dict[datetime, list[ParsedDetection]] = defaultdict(list)
        for detection in parsed:
            by_time[detection.timestamp].append(detection)

        emitted_track_ids: set[str] = set()
        track_updates: list[dict[str, Any]] = []
        provenance: list[dict[str, Any]] = []

        for timestamp in sorted(by_time.keys()):
            detections = self._to_stonesoup_detections(by_time[timestamp])
            if not detections:
                continue

            associations = self._associator.associate(self._tracks, detections, timestamp)
            associated_detection_ids: set[str] = set()

            for track in list(self._tracks):
                hypothesis = associations[track]
                if _is_associated_measurement(hypothesis.measurement):
                    # Recompute measurement predictions with each detection's native model.
                    hypothesis.measurement_prediction = None
                    track.append(self._updater.update(hypothesis))
                    parsed_det = hypothesis.measurement.metadata["atlas_parsed"]
                    self._record_input(track, parsed_det)
                    associated_detection_ids.add(parsed_det.observation_id)
                else:
                    track.append(hypothesis.prediction)

            unassociated = [
                detection
                for detection in detections
                if detection.metadata["atlas_observation_id"] not in associated_detection_ids
            ]
            for detection in unassociated:
                track = self._initiate_track(detection, timestamp)
                parsed_det = detection.metadata["atlas_parsed"]
                self._record_input(track, parsed_det)
                self._tracks.add(track)

            to_delete = self._deleter.delete_tracks(self._tracks)
            self._tracks -= to_delete

            for track in self._tracks:
                track_id = self._track_id(track)
                if track_id in emitted_track_ids:
                    continue
                update = self._track_update(track, track_id)
                if update is None:
                    continue
                emitted_track_ids.add(track_id)
                track_updates.append(update)
                provenance.append({
                    "track_id": track_id,
                    "engine_name": "stone-soup",
                    "inputs": list(self._track_inputs[track_id]),
                    "json": {
                        "kind": "stone_soup_native_measurements",
                        "stonesoup_track_key": self._track_keys[id(track)],
                        "dem_loaded": self._dem is not None,
                    },
                })

        return {"track_updates": track_updates, "provenance": provenance}

    def _to_stonesoup_detections(self, parsed: list[ParsedDetection]) -> set[Detection]:
        detections: set[Detection] = set()
        for item in parsed:
            detection = build_detection(item, dem=self._dem)
            if detection is not None:
                detections.add(detection)
        return detections

    def _initiate_track(self, detection: Detection, timestamp: datetime) -> Track:
        parsed: ParsedDetection = detection.metadata["atlas_parsed"]
        seed = detection.metadata.get("atlas_dem_seed")
        if isinstance(seed, tuple) and len(seed) == 3:
            x, y, z = seed
        elif parsed.kind == MeasurementKind.CARTESIAN:
            x, y, z = parsed.x, parsed.y, parsed.z
        else:
            x, y, z = self._fallback_seed(parsed)

        prior = GaussianState(
            StateVector([[x], [0.0], [y], [0.0], [z], [0.0]]),
            CovarianceMatrix(np.diag([750.0**2, 50.0, 750.0**2, 50.0, 150.0**2, 25.0])),
            timestamp=timestamp,
        )
        hypothesis = SingleHypothesis(prediction=prior, measurement=detection)
        return Track([self._updater.update(hypothesis)])

    def _fallback_seed(self, parsed: ParsedDetection) -> tuple[float, float, float]:
        elevation_deg = parsed.elevation_deg if parsed.kind == MeasurementKind.BEARING_ELEVATION else 0.0
        direction = sightline_direction(parsed.azimuth_deg, elevation_deg)
        distance = 750.0
        return (
            parsed.sensor_x + direction[0] * distance,
            parsed.sensor_y + direction[1] * distance,
            parsed.sensor_z + direction[2] * distance,
        )

    def _record_input(self, track: Track, parsed: ParsedDetection) -> None:
        track_id = self._track_id(track)
        ref = {
            "observation_id": parsed.observation_id,
            "source_asset_id": parsed.source_asset_id,
            "observed_at": parsed.observed_at,
            "version": parsed.version,
            "measurement_kind": parsed.kind.value,
        }
        existing = self._track_inputs[track_id]
        if not any(entry["observation_id"] == ref["observation_id"] for entry in existing):
            existing.append(ref)

    def _track_id(self, track: Track) -> str:
        key = id(track)
        if key not in self._track_keys:
            digest = hashlib.sha256(str(key).encode("utf-8")).hexdigest()[:16]
            self._track_keys[key] = digest
        return f"track_stonesoup_{self._track_keys[key]}"

    def _track_update(self, track: Track, track_id: str) -> dict[str, Any] | None:
        if self._origin_lat is None or self._origin_lon is None:
            return None
        state = track.states[-1]
        x = float(state.state_vector[0, 0])
        y = float(state.state_vector[2, 0])
        z = float(state.state_vector[4, 0])
        latitude, longitude = xy_to_latlon(x, y, self._origin_lat, self._origin_lon)
        observed_at = state.timestamp.isoformat().replace("+00:00", "Z")
        inputs = self._track_inputs.get(track_id, [])
        provenance_object_id = f"fusion_prov_{track_id}"
        altitude_m = self._dem.elevation_at_xy(x, y) if self._dem is not None else z
        pos_sigma_x = float(np.sqrt(state.covar[0, 0]))
        pos_sigma_y = float(np.sqrt(state.covar[4, 4]))
        uncertainty = max(50.0, math.hypot(pos_sigma_x, pos_sigma_y))
        return {
            "track_id": track_id,
            "provenance_object_id": provenance_object_id,
            "json": {
                "components": {
                    "telemetry": {
                        "latitude": latitude,
                        "longitude": longitude,
                        "altitude_m": altitude_m,
                        "observed_at": observed_at,
                        "uncertainty_radius_m": uncertainty,
                    },
                    "fusion_summary": {
                        "confidence": 0.75,
                        "observed_at": observed_at,
                        "provenance_object_id": provenance_object_id,
                        "source_count": len(inputs),
                    },
                    "custom_stone_soup_fusion": {
                        "method": "extended_kalman_native_measurements",
                        "observation_count": len(inputs),
                    },
                },
            },
        }


def _is_associated_measurement(measurement: Detection | MissedDetection | None) -> bool:
    return (
        measurement is not None
        and not isinstance(measurement, MissedDetection)
        and measurement.measurement_model is not None
    )
