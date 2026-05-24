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
  arrivalAt?: Date;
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

export interface FusionSessionOptions {
  scenarioDir?: string;
}

export interface FusionSession {
  fuseBatch(observations: ScenarioObservation[]): ModelResult | Promise<ModelResult>;
  close?(): void | Promise<void>;
}

export interface FusionModel {
  name: string;
  version: string;
  createSession(options?: FusionSessionOptions): FusionSession;
}

export interface ReplayConfig {
  tick_ms: number;
  speed: number;
}

export interface RunOptions {
  model?: string;
  tickMs?: number;
  speed?: number;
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
  tick_count: number;
  sim_duration_ms: number;
}

export interface StreamTickLog {
  sim_time: string;
  batch_size: number;
  track_update_count: number;
  active_track_count: number;
}

export interface ScenarioRun {
  name: string;
  model: string;
  observations: ScenarioObservation[];
  result: ModelResult;
  checkpoint: Checkpoint | null;
  summary: ReplaySummary;
  streamLog: StreamTickLog[];
  durationMs: number;
  outDir: string;
}

export interface ExpectedStreamRules {
  min_track_count_at_end?: number;
  max_track_count?: number;
  must_remain_tracked_after_gap?: boolean;
}

export interface ScenarioScore {
  behavior_match: boolean;
  summary_match: boolean;
  stream_match: boolean;
  expected_track_count: number | null;
  track_count_match: boolean;
  truth_position_error_m: number | null;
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
  behavior_match: boolean;
  summary_match: boolean;
  actual_track_count: number;
  expected_track_count: number | null;
  track_count_match: boolean;
  truth_position_error_m: number | null;
}
