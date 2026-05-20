#!/usr/bin/env node

import { checkAll, runAll, runScenario, benchmark } from "./harness/runtime.js";
import { scenarioNames } from "./harness/scenarios.js";
import { modelNames } from "./models/index.js";
import { stable } from "./lib/json.js";
import type { BenchmarkOptions, ScenarioRun } from "./harness/types.js";

interface ParsedArgs {
  command: string | undefined;
  rest: string[];
  options: BenchmarkOptions;
}

function usage(): void {
  console.log(`Usage:
  atlas-fusion-harness list
  atlas-fusion-harness models
  atlas-fusion-harness run <scenario> [--model <name>]
  atlas-fusion-harness run-all [--model <name>]
  atlas-fusion-harness check [--model <name>]
  atlas-fusion-harness benchmark [--model <name>] [--iterations <n>]
`);
}

function parseArgs(argv: string[]): ParsedArgs {
  const args = [...argv];
  const options: BenchmarkOptions = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--model") {
      const value = args[i + 1];
      if (!value) {
        throw new Error("--model requires a name");
      }
      options.model = value;
      args.splice(i, 2);
      i--;
    } else if (args[i] === "--iterations") {
      const value = Number(args[i + 1]);
      if (!Number.isInteger(value) || value <= 0) {
        throw new Error("--iterations requires a positive integer");
      }
      options.iterations = value;
      args.splice(i, 2);
      i--;
    }
  }
  return { command: args[0], rest: args.slice(1), options };
}

function printRun(run: ScenarioRun): void {
  console.log(`${run.name}: observations=${run.summary.observation_count} track_updates=${run.summary.track_update_count} provenance=${run.summary.provenance_count} checkpoint_observed_at=${run.summary.checkpoint_observed_at} checkpoint_observation_id=${run.summary.checkpoint_observation_id} duration_ms=${run.durationMs.toFixed(3)}`);
}

function main(): number {
  const { command, rest, options } = parseArgs(process.argv.slice(2));
  if (!command || command === "help" || command === "--help" || command === "-h") {
    usage();
    return 0;
  }
  if (command === "list") {
    console.log(scenarioNames().join("\n"));
    return 0;
  }
  if (command === "models") {
    console.log(modelNames().join("\n"));
    return 0;
  }
  if (command === "run") {
    const name = rest[0];
    if (!name) {
      throw new Error("run requires a scenario name");
    }
    printRun(runScenario(name, options));
    return 0;
  }
  if (command === "run-all") {
    for (const run of runAll(options)) {
      printRun(run);
    }
    return 0;
  }
  if (command === "check") {
    let ok = true;
    for (const result of checkAll(options)) {
      if (result.ok) {
        printRun(result.run);
        console.log(`${result.run.name}: ok`);
        continue;
      }
      ok = false;
      console.error(result.message);
      if (result.expected) {
        console.error("expected:", JSON.stringify(stable(result.expected), null, 2));
        console.error("got:", JSON.stringify(stable(result.got), null, 2));
      }
    }
    return ok ? 0 : 1;
  }
  if (command === "benchmark") {
    for (const result of benchmark(options)) {
      console.log(`${result.scenario}: model=${result.model} iterations=${result.iterations} mean_ms=${result.mean_ms.toFixed(3)} min_ms=${result.min_ms.toFixed(3)} max_ms=${result.max_ms.toFixed(3)}`);
    }
    return 0;
  }
  throw new Error(`unknown command "${command}"`);
}

try {
  process.exit(main());
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
