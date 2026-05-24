#!/usr/bin/env node

import { checkAll, runAll, runScenario, benchmark } from "./harness/runtime.js";
import { scenarioNames } from "./harness/scenarios.js";
import { acceptScenario, generateScenarios, scaffoldScenario, validateScenarios } from "./harness/authoring.js";
import { installScenarioCatalog } from "./harness/catalog/install.js";
import { modelNames } from "../models/index.js";
import { stable } from "./lib/json.js";
import type { BenchmarkOptions, ScenarioRun } from "./harness/types.js";
import type { ScenarioTemplate } from "./harness/authoring.js";

interface ParsedArgs {
  command: string | undefined;
  rest: string[];
  options: BenchmarkOptions & {
    accept?: boolean;
    count?: number;
    force?: boolean;
    seed?: string;
    template?: ScenarioTemplate;
  };
}

function usage(): void {
  console.log(`Usage:
  atlas-fusion-harness list
  atlas-fusion-harness models
  atlas-fusion-harness run <scenario> [--model <name>] [--speed <n>] [--tick-ms <ms>]
  atlas-fusion-harness run-all [--model <name>] [--speed <n>] [--tick-ms <ms>]
  atlas-fusion-harness check [--model <name>] [--speed <n>] [--tick-ms <ms>]
  atlas-fusion-harness benchmark [--model <name>] [--iterations <n>] [--speed <n>] [--tick-ms <ms>]
    (runs every registered model when --model is omitted)
  atlas-fusion-harness scenario:new <name> --template <point|bearing|adsb-camera> [--accept] [--model <name>] [--force]
  atlas-fusion-harness scenario:accept <name> [--model <name>]
  atlas-fusion-harness scenario:validate [<name>]
  atlas-fusion-harness scenario:generate <family> --seed <seed> [--count <n>]
  atlas-fusion-harness scenario:install [--force]
`);
}

function parseArgs(argv: string[]): ParsedArgs {
  const args = [...argv];
  const options: ParsedArgs["options"] = {};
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
    } else if (args[i] === "--template") {
      const value = args[i + 1] as ScenarioTemplate | undefined;
      if (!value || !["point", "bearing", "adsb-camera"].includes(value)) {
        throw new Error("--template requires one of: point, bearing, adsb-camera");
      }
      options.template = value;
      args.splice(i, 2);
      i--;
    } else if (args[i] === "--seed") {
      const value = args[i + 1];
      if (!value) {
        throw new Error("--seed requires a value");
      }
      options.seed = value;
      args.splice(i, 2);
      i--;
    } else if (args[i] === "--count") {
      const value = Number(args[i + 1]);
      if (!Number.isInteger(value) || value <= 0) {
        throw new Error("--count requires a positive integer");
      }
      options.count = value;
      args.splice(i, 2);
      i--;
    } else if (args[i] === "--accept") {
      options.accept = true;
      args.splice(i, 1);
      i--;
    } else if (args[i] === "--force") {
      options.force = true;
      args.splice(i, 1);
      i--;
    } else if (args[i] === "--speed") {
      const value = Number(args[i + 1]);
      if (!Number.isFinite(value) || value < 0) {
        throw new Error("--speed requires a non-negative number (0 = as fast as possible)");
      }
      options.speed = value;
      args.splice(i, 2);
      i--;
    } else if (args[i] === "--tick-ms") {
      const value = Number(args[i + 1]);
      if (!Number.isInteger(value) || value <= 0) {
        throw new Error("--tick-ms requires a positive integer");
      }
      options.tickMs = value;
      args.splice(i, 2);
      i--;
    }
  }
  return { command: args[0], rest: args.slice(1), options };
}

function printRun(run: ScenarioRun): void {
  console.log([
    `${run.name}:`,
    `observations=${run.summary.observation_count}`,
    `ticks=${run.summary.tick_count}`,
    `sim_ms=${run.summary.sim_duration_ms}`,
    `track_updates=${run.summary.track_update_count}`,
    `provenance=${run.summary.provenance_count}`,
    `checkpoint_observed_at=${run.summary.checkpoint_observed_at}`,
    `checkpoint_observation_id=${run.summary.checkpoint_observation_id}`,
    `duration_ms=${run.durationMs.toFixed(3)}`,
  ].join(" "));
}

async function main(): Promise<number> {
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
    printRun(await runScenario(name, options));
    return 0;
  }
  if (command === "run-all") {
    for (const run of await runAll(options)) {
      printRun(run);
    }
    return 0;
  }
  if (command === "check") {
    const checkOptions = { ...options, speed: options.speed ?? 0 };
    let ok = true;
    for (const result of await checkAll(checkOptions)) {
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
    const benchmarkOptions = { ...options, speed: options.speed ?? 0 };
    for (const result of await benchmark(benchmarkOptions)) {
      const truthError = result.truth_position_error_m === null
        ? "n/a"
        : `${result.truth_position_error_m.toFixed(1)}m`;
      const expectedTracks = result.expected_track_count === null ? "?" : String(result.expected_track_count);
      console.log([
        result.scenario,
        `model=${result.model}`,
        `mean_ms=${result.mean_ms.toFixed(3)}`,
        `behavior_match=${result.behavior_match ? "yes" : "no"}`,
        `summary_match=${result.summary_match ? "yes" : "no"}`,
        `tracks=${result.actual_track_count}/${expectedTracks}`,
        `truth_err=${truthError}`,
      ].join(" | "));
    }
    return 0;
  }
  if (command === "scenario:new") {
    const name = rest[0];
    if (!name) {
      throw new Error("scenario:new requires a scenario name");
    }
    if (!options.template) {
      throw new Error("scenario:new requires --template <point|bearing|adsb-camera>");
    }
    const dir = scaffoldScenario(name, {
      template: options.template,
      force: options.force,
    });
    console.log(`${name}: created ${dir}`);
    if (options.accept) {
      const summary = await acceptScenario(name, { model: options.model });
      console.log(`${name}: accepted expected summary`);
      console.log(JSON.stringify(stable(summary), null, 2));
    }
    return 0;
  }
  if (command === "scenario:accept") {
    const name = rest[0];
    if (!name) {
      throw new Error("scenario:accept requires a scenario name");
    }
    const summary = await acceptScenario(name, { model: options.model });
    console.log(`${name}: accepted expected summary`);
    console.log(JSON.stringify(stable(summary), null, 2));
    return 0;
  }
  if (command === "scenario:validate") {
    const issues = validateScenarios(rest[0]);
    for (const issue of issues) {
      console.error(`${issue.scenario}: ${issue.file}: ${issue.message}`);
    }
    if (issues.length > 0) {
      return 1;
    }
    console.log(rest[0] ? `${rest[0]}: ok` : "scenarios: ok");
    return 0;
  }
  if (command === "scenario:install") {
    await installScenarioCatalog({ force: options.force, accept: true });
    console.log("scenario catalog installed and accepted");
    return 0;
  }
  if (command === "scenario:generate") {
    const family = rest[0];
    if (!family) {
      throw new Error("scenario:generate requires a family name");
    }
    if (!options.seed) {
      throw new Error("scenario:generate requires --seed <seed>");
    }
    for (const generated of generateScenarios(family, options.seed, options.count || 1)) {
      console.log(`${generated.name}: generated ${generated.directory}`);
    }
    return 0;
  }
  throw new Error(`unknown command "${command}"`);
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
