# Current Goals

## Scope

Keep the near-term goal narrow:

1. The harness and eventual Atlas integration should be able to process data as
   a real-time stream.
2. The harness should support a large, organized benchmark suite.
3. Models should be deterministic, repeatable, and scored with traceable
   failure points.

This document is not a full model design. It defines what the benchmark system
needs to prove.

## Core Benchmark Architecture

Scenarios should be built from a simulated world, not from pre-decided
observation dumps.

The intended flow is:

```text
world truth -> sensor simulation -> observations -> fusion model -> scored tracks
```

The scenario source of truth should define:

- sensors: position, orientation, field of view, range, precision, latency,
  update rate, and failure modes
- targets: position and motion over time, physical class, emitted signals,
  appearance, and behavior
- environment: terrain, occlusion, weather, roads, altitude constraints, and
  other context that affects what sensors can observe
- emissions: ADS-B, radio, visual signature, acoustic signature, or no active
  emission at all

`observations.ndjson` should be a generated artifact of that world. Hand-written
observation fixtures are still useful for tiny regressions, but the benchmark
system should primarily answer: given these sensors and these moving targets,
what would each sensor actually report over simulated time?

## Goal 1: Real-Time-Capable Processing

**Harness v1 status:** implemented. All scenarios replay through a simulated
stream (`replay.tick_ms`, optional `arrival_at`, `--speed` for wall-clock
compression). Models use `createSession()` + `fuseBatch()` per tick.

The harness does not need to run wall-clock real time, but it must model
real-time behavior.

Scenarios should include:

- measurement time: when the sensor event happened
- arrival time: when the data became available to the fusion system
- latency: derived or explicit delay between measurement and arrival
- ordering: data may arrive in order, late, duplicated, corrected, or buffered
- stream state: enough context for a model to update tracks incrementally

Stream replay is the only runner path. Use `--speed 0` for CI and `--speed 60`
(or higher) to watch a long scenario complete quickly.

The output should make it clear whether a model only works with hindsight or can
make correct decisions as data arrives (`stream-log.ndjson`, `expected/stream.json`).

## Goal 2: Long Simulated Timelines

Benchmarks should support scenarios that simulate long periods, such as 30
minutes, without taking 30 minutes to run.

A long scenario should define:

- a simulated start and end time
- truth tracks over time
- sensor configuration and target behavior over time
- generated sensor observations over time
- expected periods where the model has enough evidence to fuse
- periods where ambiguity is acceptable
- periods where the model should avoid overconfident output

Example:

```text
simulation duration: 30 minutes
wall-clock runtime: seconds
sensor replay: ordered by simulated arrival time
score interval: every 1 simulated second
```

The pass/fail question should not be only "did the final output match?" It
should ask how often the model was correct throughout the scenario.

## Goal 3: Score Models Out Of 100

Each scenario should produce a deterministic score.

The score should combine practical behavior:

- correct track count
- duplicate-track suppression
- target association accuracy
- identity continuity
- position accuracy
- uncertainty calibration
- confidence calibration
- false-positive resistance
- correct handling of late or out-of-order data
- time-to-fusion once enough evidence exists

The score should be repeatable for the same model, scenario, generator version,
and seed.

## Goal 4: Traceable Failure Points

A bad score should be inspectable.

Benchmark output should identify:

- the simulated time of failure
- the target or observation involved
- the expected behavior
- the actual model output
- the scoring rule that failed
- the source observations/provenance that drove the model decision

This matters because benchmark volume is only useful if failures can be
debugged. A model scoring 72/100 should tell us why it lost 28 points.

## Goal 5: Early Fusion Is Allowed

Some scenarios should define an expected time when the model has enough evidence
to fuse two tracks. If a model fuses correctly before that time, the harness
should be able to credit it.

This means expected behavior should be expressed as windows, not only exact
timestamps.

Example:

```text
acceptable:
  model fuses track A and track B any time after 00:04:30
expected:
  model should fuse by 00:06:00
penalty:
  model has not fused by 00:06:00
bonus:
  model fuses correctly before 00:05:00 without later identity mistakes
```

Early fusion should only be rewarded when later evidence confirms it was right.

## Goal 6: Lots Of Benchmarks, Organized

The system should support many benchmark cases without becoming impossible to
navigate.

Use two layers:

- hand-authored scenarios for readable examples and regression anchors
- generated scenarios for scale

Generated scenarios should preserve:

- family name
- generator version
- seed
- scenario parameters
- truth timeline
- expected behavior windows
- scoring configuration

The goal is not just many files. The goal is many reproducible tests that can be
filtered, rerun, scored, and debugged.

## Near-Term Artifact Shape

Extend scenarios beyond `observations.ndjson` and `expected/summary.json`.

Target shape:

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

For generated scenarios:

```text
generated/<family>/<seed>/
  config.json
  world.json
  observations.ndjson
  truth.json
  scoring.json
  expected/
    metrics.json
```

`world.json`, `truth.json`, and `scoring.json` are for generators, harnesses,
and scorers only. Models must not read them. The model receives the same
streaming observations it would receive from real sensors.

## Non-Goals For Now

- Do not make ATLAS2 end-to-end service execution the primary benchmark path.
- Do not require wall-clock real-time test runs.
- Do not optimize for one ADS-B plus camera model only.
- Do not accept nondeterministic model scores.
- Do not treat final-state-only checks as sufficient.

## Current Definition Of Success

The current phase is successful when we can:

1. define deterministic streaming scenarios with simulated time
2. generate observations from simulated sensors, targets, emissions, and
   environment constraints
3. generate large scenario families from seeds
4. run a model against those scenarios quickly
5. score the model out of 100
6. explain every major point loss with concrete time, target, observation, and
   output evidence
