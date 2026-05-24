import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";

import type { ModelResult, ScenarioObservation } from "../../src/harness/types.js";
import { fusionModelDir } from "../../src/paths.js";
import { toWireObservations } from "./serialize.js";

interface RunnerResponse {
  ok: boolean;
  error?: string;
  track_updates?: ModelResult["trackUpdates"];
  provenance?: ModelResult["provenance"];
}

export class StoneSoupClient {
  private proc: ChildProcessWithoutNullStreams;
  private reader: readline.Interface;
  private pending = Promise.resolve();

  private constructor(proc: ChildProcessWithoutNullStreams, reader: readline.Interface) {
    this.proc = proc;
    this.reader = reader;
  }

  static async connect(options: { scenarioDir?: string } = {}): Promise<StoneSoupClient> {
    const python = resolvePython();
    const modelDir = stoneSoupModelDir();
    const proc = spawn(python, ["-m", "runner"], {
      cwd: modelDir,
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        ...process.env,
        PYTHONPATH: modelDir,
      },
    });

    const reader = readline.createInterface({ input: proc.stdout });
    const stderrChunks: string[] = [];
    proc.stderr.on("data", (chunk: Buffer) => {
      stderrChunks.push(chunk.toString("utf8"));
    });

    const client = new StoneSoupClient(proc, reader);
    proc.on("exit", (code) => {
      if (code !== 0 && code !== null) {
        const detail = stderrChunks.join("").trim();
        throw new Error(
          detail
            ? `stone-soup runner exited with code ${code}: ${detail}`
            : `stone-soup runner exited with code ${code}`,
        );
      }
    });

    try {
      await client.request({
        cmd: "init",
        ...(options.scenarioDir ? { scenario_dir: options.scenarioDir } : {}),
      });
    } catch (err) {
      client.close();
      const detail = stderrChunks.join("").trim();
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(
        detail
          ? `${message}\nstone-soup stderr:\n${detail}`
          : message,
      );
    }
    return client;
  }

  async fuseBatch(observations: ScenarioObservation[]): Promise<ModelResult> {
    const response = await this.request({
      cmd: "fuse_batch",
      observations: toWireObservations(observations),
    });
    return {
      trackUpdates: response.track_updates || [],
      provenance: (response.provenance || []).map((record) => ({
        ...record,
        engine_name: record.engine_name || "stone-soup",
      })),
    };
  }

  close(): void {
    try {
      this.proc.stdin.write(`${JSON.stringify({ cmd: "shutdown" })}\n`);
    } catch {
      // process may already be closed
    }
    this.reader.close();
    this.proc.kill();
  }

  private request(payload: Record<string, unknown>): Promise<RunnerResponse> {
    const run = this.pending.then(() => this.requestOnce(payload));
    this.pending = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private requestOnce(payload: Record<string, unknown>): Promise<RunnerResponse> {
    return new Promise((resolve, reject) => {
      const onLine = (line: string) => {
        this.reader.off("line", onLine);
        try {
          const parsed = JSON.parse(line) as RunnerResponse;
          if (!parsed.ok) {
            reject(new Error(parsed.error || "stone-soup runner error"));
            return;
          }
          resolve(parsed);
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      };

      this.reader.on("line", onLine);
      this.proc.stdin.write(`${JSON.stringify(payload)}\n`, (err) => {
        if (err) {
          this.reader.off("line", onLine);
          reject(err);
        }
      });
    });
  }
}

function resolvePython(): string {
  const configured = process.env.ATLAS_STONE_SOUP_PYTHON;
  if (configured) {
    return configured;
  }
  const localVenv = path.join(stoneSoupModelDir(), ".venv", "bin", "python");
  if (fs.existsSync(localVenv)) {
    return localVenv;
  }
  return "python3";
}

export function stoneSoupModelDir(): string {
  return fusionModelDir("stone-soup");
}

export function stoneSoupPyprojectPath(): string {
  return path.join(stoneSoupModelDir(), "pyproject.toml");
}

export function stoneSoupIsInstalled(): boolean {
  if (!fs.existsSync(stoneSoupPyprojectPath())) {
    return false;
  }
  const runnerMain = path.join(stoneSoupModelDir(), "runner", "__main__.py");
  return fs.existsSync(runnerMain);
}
