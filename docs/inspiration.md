# Inspiration And Reference Projects

This document is a working index of outside projects worth studying when the
fusion harness gets stuck. The goal is not to copy their architecture wholesale.
The goal is to keep a short list of real systems that have already solved
pieces of the problem: scenario simulation, sensor modeling, tracking,
evaluation, ADS-B ingest, and multi-sensor calibration.

Use this file when designing generators, metrics, model APIs, debug output, or
scenario families.

## How To Use This File

When investigating a design problem:

1. Pick the closest problem category below.
2. Open the linked projects.
3. Look for concrete mechanics: file formats, scenario definitions, metrics,
   sensor abstractions, update loops, provenance/debug output, and reproducible
   seeds.
4. Write down what we want to borrow in our own docs before changing the
   harness.

Do not treat these projects as requirements. Treat them as examples of how
other people decomposed similar systems.

## Tracking And Data Fusion Frameworks

### Stone Soup

- Project: https://github.com/dstl/Stone-Soup
- Docs: https://stonesoup.readthedocs.io/
- Examples: https://stonesoup.readthedocs.io/en/latest/auto_examples/

Why it matters:

- It is directly about target tracking and state estimation.
- It separates ground truth, detection simulation, measurement models,
  predictors, updaters, data association, track management, and metrics.
- It is a strong reference for our world-first benchmark direction: truth
  exists separately from measurements, and measurements can be simulated with
  detection probability, clutter, and noise.

What to inspect:

- simulator and sensor model abstractions
- data association APIs
- metric generation
- examples that generate ground truth, detections, clutter, and tracks

Potential Atlas Fusion takeaways:

- Keep truth, observations, and model outputs as separate artifacts.
- Make sensor error explicit instead of burying it inside fixtures.
- Treat metrics as first-class outputs, not just pass/fail summaries.

### MathWorks Sensor Fusion And Tracking Examples

- Docs: https://www.mathworks.com/help/fusion/
- Tracking examples: https://www.mathworks.com/help/fusion/examples.html

Why it matters:

- It is a mature commercial reference for multi-object tracking, sensor
  simulation, assignment, filtering, and scenario-level evaluation.
- Even if we do not use MATLAB, its examples are useful for vocabulary and
  decomposing radar/camera/ADS-B style tracking problems.

What to inspect:

- track lifecycle rules
- association and assignment examples
- uncertainty and covariance handling
- scenario-level visualization and debugging conventions

## Scenario Simulation And Benchmark Harnesses

### CARLA ScenarioRunner

- Project: https://github.com/carla-simulator/scenario_runner
- Docs: https://carla-scenariorunner.readthedocs.io/
- CARLA traffic simulation overview:
  https://carla.readthedocs.io/en/latest/ts_traffic_simulation_overview/

Why it matters:

- It treats scenarios as executable simulations rather than static input dumps.
- It supports Python scenario definitions and OpenSCENARIO-style descriptions.
- It is a good reference for separating scenario definition, simulator
  execution, agent/model execution, and scoring.

What to inspect:

- scenario definition shape
- how routes, actors, and environmental conditions are represented
- how scenario execution is separated from the autonomous agent under test
- how results are emitted for repeatable evaluation

Potential Atlas Fusion takeaways:

- `world.json` should describe actors, sensors, environment, and timing.
- Generated observations should be a product of executing that world.
- Scenario definitions should stay inspectable even when generated at scale.

### OpenSCENARIO

- ASAM OpenSCENARIO: https://www.asam.net/standards/detail/openscenario/

Why it matters:

- It is an industry scenario description standard for simulated behavior over
  time.
- We probably do not want to adopt it directly, but it is useful inspiration for
  describing actors, maneuvers, triggers, and timelines.

What to inspect:

- actor/entity definitions
- event triggers and time windows
- parameterized logical scenarios vs concrete scenarios

## Autonomous Driving Datasets And Evaluation

### nuScenes Devkit

- Project: https://github.com/nutonomy/nuscenes-devkit
- Dataset: https://www.nuscenes.org/
- Tracking task: https://www.nuscenes.org/tracking

Why it matters:

- It is a widely used multi-sensor dataset and evaluation toolkit.
- The devkit includes tracking evaluation code and a history of metric changes.
- It is useful for thinking about deterministic scoring, identity switches,
  false positives, missed targets, and per-class behavior.

What to inspect:

- tracking evaluation implementation
- metric output shape
- handling of custom datasets/classes
- result file format and leaderboard conventions

Potential Atlas Fusion takeaways:

- Score models with multiple practical metrics, not one summary number only.
- Preserve machine-readable metric breakdowns next to the 0-100 score.
- Make class-specific or sensor-family-specific scoring possible.

### MMDetection3D

- Project: https://github.com/open-mmlab/mmdetection3d
- Docs: https://mmdetection3d.readthedocs.io/

Why it matters:

- It is a large open framework for 3D detection across datasets like KITTI,
  nuScenes, Waymo, Lyft, ScanNet, and SUN RGB-D.
- It is not our kind of lightweight fusion harness, but it is useful for seeing
  how a mature project organizes datasets, model configs, result formats, and
  evaluation adapters.

What to inspect:

- dataset abstraction
- evaluator abstraction
- config organization
- result conversion between model-native and benchmark-native formats

### OpenPCDet

- Project: https://github.com/open-mmlab/OpenPCDet

Why it matters:

- It is another mature 3D perception codebase with dataset adapters and
  evaluation workflows.
- Useful as a reference when our benchmark suite needs many scenario families
  without making the runtime model API messy.

What to inspect:

- dataset templates
- batch/result format
- evaluation adapters

## ADS-B And Aviation Data Pipelines

### OpenSky pyopensky

- Project: https://github.com/open-aviation/pyopensky
- Docs: https://mode-s.org/pyopensky/
- OpenSky Network: https://opensky-network.org/

Why it matters:

- It exposes live and historical ADS-B/Mode S data for analysis.
- It includes trajectory reconstruction and spatial/temporal filtering.
- It is a good source of real-world ADS-B behavior for generator parameters:
  gaps, latency, position quality, receiver coverage, and trajectory shape.

What to inspect:

- live state vector access
- historical query shape
- trajectory reconstruction
- spatial and temporal filtering conventions

### readsb

- Project: https://github.com/wiedehopf/readsb

Why it matters:

- It is a real ADS-B decoder/server used by live aircraft tracking stacks.
- It helps us understand what a practical receiver pipeline emits and what
  downstream tools expect.

What to inspect:

- JSON output shape
- timestamp handling
- receiver/feed configuration
- history recording and track output conventions

### jet1090 / rs1090

- Project: https://github.com/xoolive/rs1090
- Docs: https://mode-s.org/rs1090/

Why it matters:

- It provides Mode S, ADS-B, and FLARM decoding with Rust, Python, and WebAssembly
  bindings.
- Useful when we need realistic ADS-B message fields or want to generate
  lower-level aviation observations instead of only high-level aircraft points.

What to inspect:

- decoded message types
- CPR position decoding
- Python/WASM bindings
- test fixtures for ADS-B messages

### pyModeS

- Project: https://github.com/junzis/pyModeS
- Docs: https://mode-s.org/pymodes/

Why it matters:

- It is a widely referenced Python decoder for Mode S and ADS-B.
- Useful for understanding message-level ADS-B semantics and realistic decoder
  behavior.

What to inspect:

- message decoding API
- aircraft identification, velocity, altitude, and position decoding
- examples and tests

### awesome-adsb

- Project: https://github.com/rickstaa/awesome-adsb

Why it matters:

- It is a curated map of ADS-B tools, aggregators, visualizers, hardware, and
  data sources.
- Use it when we need more examples of practical ADS-B deployments or feeder
  output conventions.

## Multi-Sensor Simulation And Calibration

### MINS

- Project: https://github.com/rpng/MINS

Why it matters:

- It fuses IMU, cameras, LiDAR, GNSS, wheel sensors, VICON, and loop closure for
  localization and mapping.
- It includes multi-sensor simulation and evaluation tooling.
- Its calibration and timing concerns are relevant to our camera/ADS-B/source
  precision goals.

What to inspect:

- simulation toolbox structure
- sensor option/config design
- online calibration handling
- timing and consistency evaluation

### OpenVINS

- Project: https://github.com/rpng/open_vins
- Docs: https://docs.openvins.com/

Why it matters:

- It is a mature visual-inertial estimation system with simulation, calibration,
  state estimation, and evaluation concerns.
- Useful when thinking about uncertainty propagation and sensor calibration,
  even though our fusion targets are different.

What to inspect:

- sensor calibration representation
- simulation and evaluation flows
- deterministic replay patterns

## Research And Dataset Leads

These are useful when we need deeper examples or real data, but they should not
be the first place we look for implementation structure.

- TartanAviation: https://arxiv.org/abs/2403.03372
- TrajAir / TrajAirNet: https://github.com/castacks/trajairnet
- EagerMOT: https://github.com/aleksandrkim61/EagerMOT
- FusionTracking: https://github.com/TUMFTM/FusionTracking

## Local Follow-Up Ideas

Possible near-term changes inspired by these projects:

- Add `world.json` schemas for sensors, targets, emissions, environment, and
  source imperfections.
- Add a deterministic generator interface:
  `config + seed -> world.json + truth.json + observations.ndjson`.
- Add metric files that separate track count, duplicate suppression, identity
  continuity, position error, uncertainty calibration, and time-to-fusion.
- Add scenario-family READMEs so large generated suites stay explainable.
- Add a debug bundle format for failed scenarios: score, timeline, truth slice,
  observations, model output, and provenance.
