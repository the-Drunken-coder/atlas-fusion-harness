import { StoneSoupClient } from "./client.js";
import type {
  FusionModel,
  FusionSession,
  FusionSessionOptions,
  ModelResult,
  ScenarioObservation,
} from "../../src/harness/types.js";

export const stoneSoupModel: FusionModel = {
  name: "stone-soup",
  version: "v2",

  createSession(options?: FusionSessionOptions) {
    return new StoneSoupSession(options);
  },
};

class StoneSoupSession implements FusionSession {
  private readonly scenarioDir?: string;
  private client: StoneSoupClient | null = null;
  private opening: Promise<StoneSoupClient> | null = null;
  private closed = false;

  constructor(options?: FusionSessionOptions) {
    this.scenarioDir = options?.scenarioDir;
  }

  async fuseBatch(observations: ScenarioObservation[]): Promise<ModelResult> {
    if (observations.length === 0) {
      return { trackUpdates: [], provenance: [] };
    }
    const client = await this.ensureClient();
    return client.fuseBatch(observations);
  }

  private async closeInternal(): Promise<void> {
    if (this.closed) {
      return;
    }
    this.closed = true;
    if (this.client) {
      this.client.close();
      this.client = null;
    }
    this.opening = null;
  }

  close(): Promise<void> {
    return this.closeInternal();
  }

  private ensureClient(): Promise<StoneSoupClient> {
    if (this.client) {
      return Promise.resolve(this.client);
    }
    if (!this.opening) {
      this.opening = StoneSoupClient.connect({ scenarioDir: this.scenarioDir }).then((client) => {
        this.client = client;
        return client;
      });
    }
    return this.opening;
  }
}
