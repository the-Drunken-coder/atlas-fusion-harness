# Benchmark Strategy

## Purpose

The harness should grow into a benchmark factory, not a pile of hand-written
fixtures. Hand-written scenarios are still useful, but only as named examples
and regression anchors. Scale should come from parameterized scenario families
that generate many deterministic variants.

The target is to test data-fusion behavior across messy real-world sensing:
duplicate sources, incomplete geometry, observation latency, poor calibration,
identity conflicts, appearance clues, terrain constraints, weather, occlusion,
and real-time streams with out-of-order updates.

## World-First Scenario Model

Generated benchmarks should start from a truth-world simulation. The benchmark
author should describe sensors, targets, emissions, and environment; the harness
should derive the observations that a real fusion model would receive.

The intended pipeline is:

```text
scenario config
  -> world truth
  -> sensor perception simulation
  -> observations.ndjson
  -> model output
  -> score against truth
```

This avoids baking the desired association answer into the input data. A
scenario should not primarily say "these two tracks are the same." It should
say "these sensors existed here, this target moved here, these emissions and
visibility constraints existed, and these are the observations produced by that
world."

World definitions should cover:

- sensor placement: position, orientation, field of view, range, clock behavior,
  update rate, latency, and precision
- sensor capability: ADS-B receiver, optical camera, thermal camera, acoustic
  sensor, radio sensor, plate reader, or other observation source
- target truth: path, speed, altitude, class, size, visual appearance,
  identifiers, and emitted signals
- environment: terrain or DEM, line of sight, occlusion, roads, weather,
  lighting, and other context that changes observability
- source imperfections: noise, bias, calibration error, missed detections,
  duplicates, false positives, buffering, and stale reports

`observations.ndjson` should be reproducible generated data. The model only
sees observations; scoring sees the hidden truth and explains where model
outputs diverged.

## Scenario Classes

Use these classes as the top-level organization for benchmark families.

### 1. Duplicate Source Deconfliction

Multiple sensors report the same underlying target and should not create
duplicate tracks.

Examples:

- two ADS-B receivers report the same aircraft with different receive latency
- two cameras see the same person from different angles
- two acoustic/radio sensors report one emitter with overlapping uncertainty
- one sensor repeats the same event after reconnecting

Success signals:

- one durable track per true target
- provenance references all supporting observations
- confidence improves when independent sources agree
- duplicates are suppressed without losing source history

### 2. Multi-View Geometry

Two or more partial views should produce a better location estimate together
than separately.

Examples:

- two cameras provide bearing-only observations of one vehicle
- camera bearing plus rough range intersects with a road segment
- camera bearing plus DEM/terrain rules out impossible ground points
- camera sightline intersects a building edge or hillside

Success signals:

- fused location lies near the geometric intersection or feasible terrain point
- uncertainty shrinks when viewpoints are well separated
- uncertainty stays large when viewpoints are nearly parallel
- impossible positions are rejected or downweighted

### 3. Identity And Appearance Association

The model should use semantic clues without treating them as perfect identity.

Examples:

- "man in blue shirt and black pants" moves across two cameras
- red car observed by one camera, then another camera, then a plate reader
- person appearance changes under poor lighting
- two similar red cars cross near each other

Success signals:

- appearance contributes to association score
- ambiguous appearance does not force a merge
- conflicting identity evidence lowers confidence
- tracks can split or stay tentative when evidence is weak

### 4. Kinematic Continuity

Movement should constrain association.

Examples:

- vehicle continues along a road at plausible speed
- aircraft ADS-B drops out and reappears near predicted state
- person walks through an occluded zone between cameras
- target turns sharply and violates the simple constant-velocity prediction

Success signals:

- plausible motion links observations across gaps
- impossible jumps are rejected
- uncertainty grows during dropout
- confidence recovers when observations resume

### 5. Sensor Error And Calibration

Benchmarks should explicitly model sensor error instead of hiding it.

Examples:

- camera azimuth is biased by 5 degrees
- ADS-B receiver has delayed timestamps
- GPS-like point measurements include noisy covariance
- range estimate is biased high in rain or fog

Success signals:

- estimated uncertainty reflects sensor quality
- biased sensors are detected or downweighted over time
- independent sources can correct a bad source
- persistent disagreement is visible in provenance/debug output

### 6. Clutter And False Positives

The model should not confidently track every detection.

Examples:

- camera sees birds/clouds and classifies one as aircraft
- reflections create duplicate vehicle detections
- one-off human detections appear near a real person track
- ADS-B ghost or stale replay appears after reconnect

Success signals:

- false positives stay tentative or are ignored
- one-off detections do not corrupt strong tracks
- clutter increases ambiguity rather than overconfidence

### 7. Dense Target Ambiguity

The model should handle crowded scenes.

Examples:

- many ADS-B aircraft in the same camera field of view
- two people with similar clothing cross paths
- parking lot with multiple red cars
- several boats move close together on water

Success signals:

- no identity swaps during close passes
- ambiguous observations can remain unassigned
- tracks preserve continuity after separation

### 8. Out-Of-Order And Streaming Behavior

Real-time data arrives late, duplicated, or out of order.

Examples:

- camera frame arrives after newer ADS-B observations
- sensor reconnect sends buffered observations
- duplicate observation ID appears with same version
- corrected observation arrives with a later version

Success signals:

- model uses measurement time for physics
- ingest time is still preserved for operational latency
- duplicate inputs do not duplicate tracks
- corrections update track state consistently

### 9. Environment-Constrained Fusion

External context should shape the solution space.

Examples:

- DEM constrains line-of-sight ground intersections
- roads constrain vehicle motion
- no-fly zone or altitude band constrains aircraft plausibility
- weather degrades camera confidence and range estimation

Success signals:

- impossible terrain/road/altitude hypotheses are penalized
- environmental uncertainty is reflected in output uncertainty
- model explains which constraint affected the association

### 10. Adversarial Or Conflicting Evidence

The model should degrade gracefully when sources disagree.

Examples:

- ADS-B identity says aircraft A, camera appearance implies aircraft B
- two receivers report same callsign at impossible separation
- camera sees a red car moving north while another sees red car moving south
- malicious or corrupted source injects plausible-looking observations

Success signals:

- conflict is surfaced instead of silently merged
- confidence drops or split hypotheses are produced
- provenance makes the disagreement inspectable

## Benchmark Volume Strategy

Use three layers of benchmark data.

### Hand-Written Fixtures

Purpose: readable examples and regression anchors.

Target size: 20-50 scenarios.

These should be small, named, and reviewed by humans. Each one should explain a
behavior we care about.

### Generated Scenario Families

Purpose: broad coverage.

Target size: thousands to hundreds of thousands of deterministic variants.

Each generated scenario should record:

- family name
- generator version
- random seed
- world configuration
- truth targets
- sensor configuration
- environment configuration
- emission configuration
- noise and latency parameters
- expected high-level outcome

### Stress And Soak Runs

Purpose: performance, stability, and failure discovery.

Target size: long timelines and high sensor counts.

These should focus on throughput, memory use, track churn, and whether
association quality degrades as density rises.

## Recommended Scenario Folder Shape

Extend the existing hand-written layout so even small fixtures can document the
world that produced their observations:

```text
scenarios/<name>/
  world.json
  observations.ndjson
  truth.json
  scoring.json
  expected/
    summary.json
    metrics.json
```

For generated benchmarks, use a parallel generated tree so hand-written
fixtures stay readable:

```text
generated/<family>/<seed>/<case>/
  scenario.json
  world.json
  observations.ndjson
  truth.json
  scoring.json
  config.json
  expected/
    summary.json
    metrics.json
```

`world.json` should describe the simulation inputs: sensors, targets,
environment, emissions, and imperfections. `truth.json` should describe the
actual target states and generated ground truth over time. The model should
never read either file. Scoring reads model output plus truth and computes
metrics.

Commit only small generated samples that are useful in review. Large generated
benchmark runs should be reproducible from family, seed, and count, and should
live under ignored output paths rather than creating giant source diffs.

## Metrics To Add

`summary.json` is not enough for serious benchmark work. Add metrics that score
fusion quality directly:

- true track count vs emitted track count
- duplicate-track rate
- missed-target rate
- identity-switch count
- false-association count
- unassigned-observation count
- position error over time
- uncertainty calibration, e.g. percent of truth inside reported uncertainty
- confidence calibration
- track continuity during dropout
- latency from observation time to track update

## Generator Parameters

Most scenario families should be generated from a shared parameter vocabulary:

- `duration_seconds`
- `target_count`
- `sensor_count`
- `sensor_types`
- `sensor_positions`
- `sensor_orientations`
- `sensor_field_of_view_deg`
- `sensor_range_m`
- `observation_rate_hz`
- `latency_distribution_ms`
- `dropout_rate`
- `duplicate_rate`
- `false_positive_rate`
- `position_noise_m`
- `bearing_noise_deg`
- `range_noise_m`
- `classification_error_rate`
- `appearance_similarity`
- `target_emissions`
- `terrain_profile`
- `line_of_sight_enabled`
- `occlusion_profile`
- `environment_profile`
- `weather_profile`
- `seed`

## Concrete Starter Families

Start with these generated families:

1. `adsb-duplicate-receivers`
2. `adsb-camera-stale-position`
3. `camera-camera-triangulation`
4. `camera-dem-ground-intersection`
5. `person-appearance-handoff`
6. `vehicle-appearance-kinematics`
7. `multi-target-crossing`
8. `sensor-dropout-recovery`
9. `false-positive-clutter`
10. `out-of-order-buffered-stream`

Each family should have a tiny hand-written scenario first, then a generator
that creates hundreds or thousands of variants.

## Model Design Implication

The benchmark strategy points toward a general association pipeline:

1. normalize sensor observations into typed measurement candidates
2. derive uncertainty from source precision, geometry, weather, and timing
3. generate candidate associations between observations and tracks
4. score candidates using spatial, temporal, kinematic, identity, appearance,
   and environmental evidence
5. select or defer associations
6. update tracks and write provenance explaining why

This keeps the model from becoming one hard-coded rule per scenario.
