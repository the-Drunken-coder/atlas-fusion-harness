export type JSONValue =
  | string
  | number
  | boolean
  | null
  | JSONValue[]
  | { [key: string]: JSONValue };

export interface ScenarioObservation {
  observationId: string;
  sourceAssetId: string;
  targetEntityId: string;
  observedAt: Date;
  version: number;
  json: JSONValue;
}

export interface ObservationRef {
  observation_id: string;
  source_asset_id: string;
  observed_at: string;
  version: number;
}

export interface TrackUpdate {
  track_id: string;
  provenance_object_id?: string;
  json: JSONValue;
}

export interface ProvenanceRecord {
  track_id: string;
  engine_name: string;
  inputs: ObservationRef[];
  json?: JSONValue;
}

export interface ModelResult {
  trackUpdates: TrackUpdate[];
  provenance: ProvenanceRecord[];
}

export interface FusionModel {
  name: string;
  version: string;
  fuse(observations: ScenarioObservation[]): ModelResult;
}

export interface RunOptions {
  model?: string;
}

export interface BenchmarkOptions extends RunOptions {
  iterations?: number;
}

export interface Checkpoint {
  observation_id: string;
  observed_at: string;
}

export interface ReplaySummary {
  checkpoint_observation_id: string;
  checkpoint_observed_at: string;
  engine: string;
  observation_count: number;
  provenance_count: number;
  track_update_count: number;
}

export interface ScenarioRun {
  name: string;
  model: string;
  observations: ScenarioObservation[];
  result: ModelResult;
  checkpoint: Checkpoint | null;
  summary: ReplaySummary;
  durationMs: number;
  outDir: string;
}

export type CheckResult =
  | {
      ok: true;
      run: ScenarioRun;
      expected: ReplaySummary;
    }
  | {
      ok: false;
      run: ScenarioRun;
      message: string;
      expected?: ReplaySummary;
      got?: ReplaySummary;
    };

export interface BenchmarkResult {
  scenario: string;
  model: string;
  iterations: number;
  min_ms: number;
  max_ms: number;
  mean_ms: number;
}
