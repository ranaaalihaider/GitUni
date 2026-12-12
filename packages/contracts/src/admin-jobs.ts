import type { AnalysisJobStatus, AnalysisJobTrigger } from "./index";
import type { AdminJobHealth, AdminDiagnosticStatus } from "./admin";

export interface AdminWorkerInferred {
  readonly worker_short: string;
  readonly last_heartbeat_age_s: number;
  readonly jobs: number;
}

export interface AdminJobSummary {
  readonly window_hours: number;
  readonly counts: {
    readonly pending: number;
    readonly processing: number;
    readonly completed: number;
    readonly failed: number;
  };
  readonly oldest_pending_age_s: number | null;
  readonly stale_count: number;
  readonly stuck_count: number;
  readonly failed_window: number;
  readonly completed_window: number;
  readonly failure_rate: number;
  readonly duration_p50_ms: number | null;
  readonly duration_p90_ms: number | null;
  readonly retriable_failed: number;
  readonly worker_lost_window: number;
  readonly workers_inferred: readonly AdminWorkerInferred[];
  readonly health: AdminJobHealth;
}

export interface AdminJobListItem {
  readonly id: string;
  readonly status: AnalysisJobStatus;
  readonly stage: string;
  readonly progress: number;
  readonly trigger: AnalysisJobTrigger;
  readonly attempt: number;
  readonly branch: string;
  readonly commit_short: string;
  readonly repo: {
    readonly id_short: string;
    readonly label: string;
    readonly is_private: boolean;
  };
  readonly user: {
    readonly id: string;
    readonly username: string | null;
  };
  readonly queued_at: string;
  readonly started_at: string | null;
  readonly finished_at: string | null;
  readonly queue_wait_ms: number | null;
  readonly duration_ms: number | null;
  readonly worker_short: string | null;
  readonly heartbeat_age_s: number | null;
  readonly is_stale: boolean;
  readonly is_stuck: boolean;
  readonly is_retriable: boolean;
  readonly failure_code: string | null;
  readonly failure_message: string | null;
}

export type JobDiagnosticErrorClass =
  | "RetrievalError"
  | "StaticAnalysisError"
  | "GraphIntegrityError"
  | "PersistError"
  | "TimeoutError"
  | "UnknownError";

export interface JobDiagnosticV1 {
  readonly schema: "job_diagnostic/1";
  readonly failure_code: string;
  readonly stage: string;
  readonly error_class: JobDiagnosticErrorClass;
  readonly retriable: boolean;
  readonly attempt: number;
  readonly max_attempts: number;
  readonly occurred_at: string;
  readonly worker?: {
    readonly id: string;
    readonly extractor_version: string;
  };
  readonly http?: {
    readonly status: number;
    readonly host?: string;
    readonly request_id?: string;
    readonly rate_limit?: {
      readonly remaining?: number;
      readonly reset_at?: string;
    };
  };
  readonly counts?: {
    readonly files_discovered?: number;
    readonly files_extracted?: number;
    readonly files_skipped?: number;
    readonly parse_failures?: number;
    readonly bytes_downloaded?: number;
  };
  readonly failing_file?: {
    readonly path: string;
    readonly line?: number;
  };
  readonly limits?: {
    readonly name: string;
    readonly limit: number;
    readonly observed: number;
  };
  readonly timings_ms?: Readonly<Record<string, number>>;
  readonly message?: string;
  readonly stack?: readonly string[];
  readonly redaction: {
    readonly rules_hit: number;
    readonly guard_hit: boolean;
    readonly truncated: boolean;
  };
}

export interface AdminJobEventItem {
  readonly ts: string;
  readonly stage: string;
  readonly level: "info" | "warn" | "error";
  readonly code: string | null;
  readonly message: string;
  readonly data: Readonly<Record<string, unknown>>;
}

export interface AdminJobDetail extends AdminJobListItem {
  readonly parent_job_id: string | null;
  readonly retry_chain: readonly string[];
  readonly stage_timings: Readonly<Record<string, number>>;
  readonly snapshot_persisted: boolean;
  readonly events: readonly AdminJobEventItem[];
  readonly diagnostic: JobDiagnosticV1 | null;
  readonly diagnostic_status: AdminDiagnosticStatus;
}

export interface AdminFailureBreakdown {
  readonly by_code: ReadonlyArray<{
    readonly code: string;
    readonly count: number;
    readonly retriable: boolean;
  }>;
  readonly by_stage: ReadonlyArray<{
    readonly stage: string;
    readonly count: number;
  }>;
  readonly by_day: ReadonlyArray<{
    readonly day: string;
    readonly failed: number;
    readonly completed: number;
  }>;
}

