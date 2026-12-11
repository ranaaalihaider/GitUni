import type {
  AccountStatus,
  AnalysisJobStatus,
  AnalysisJobTrigger,
  GitHubConnectionStatus,
  ProfileCategory,
} from "./index";

export type AdminAction =
  | "user_disabled"
  | "user_enabled"
  | "user_email_revealed"
  | "job_diagnostic_viewed"
  | "diagnostic_guard_triggered"
  | "audit_exported"
  | "admin_role_granted"
  | "admin_role_revoked"
  | "auth_sync_retried"
  | "email_settings_updated"
  | "email_test_sent";

export type AdminAuditSource = "admin_ui" | "sql" | "system";
export type AdminTargetType = "user" | "job" | "role" | "audit" | "system";

export const ADMIN_REASON_CODES = [
  "policy_violation",
  "abuse_or_spam",
  "security_concern",
  "user_request",
  "inactive_cleanup",
  "reinstated_after_review",
  "error_correction",
  "other",
] as const;

export type AdminReasonCode = (typeof ADMIN_REASON_CODES)[number];

export const ADMIN_CONFIG = {
  version: "1.0.0",
  pagination: { default: 25, max: 100 },
  jobs: {
    staleHeartbeatSeconds: 120,
    stuckProcessingMinutes: 15,
    pendingBacklogMinutes: 10,
    pollSeconds: 5,
  },
  audit: {
    csvMaxRows: 10000,
    diagnosticViewDedupeMinutes: 10,
  },
  rateLimit: {
    adminApiPerMinute: 60,
    mutationPerMinute: 10,
    revealEmailPerMinute: 5,
  },
} as const;

export type AdminJobHealth = "healthy" | "degraded" | "down";
export type AdminDiagnosticStatus = "present" | "missing_legacy" | "guard_filtered";

export interface AdminUserStats {
  readonly total: number;
  readonly active: number;
  readonly disabled: number;
  readonly unverified: number;
  readonly onboarding_incomplete: number;
  readonly admins: number;
  readonly by_category: {
    readonly student: number;
    readonly developer: number;
    readonly recruiter: number;
    readonly none: number;
  };
  readonly new_7d: number;
  readonly new_30d: number;
  readonly github_active: number;
}

export interface AdminUserListItem {
  readonly id: string;
  readonly username: string | null;
  readonly display_name: string | null;
  readonly category: ProfileCategory | null;
  readonly account_status: AccountStatus;
  readonly status_changed_at: string | null;
  readonly is_admin: boolean;
  readonly email_masked: string;
  readonly email_verified: boolean;
  readonly onboarding_completed: boolean;
  readonly github_status: GitHubConnectionStatus | "none";
  readonly private_access_granted: boolean;
  readonly created_at: string;
  readonly last_sign_in_at: string | null;
  readonly repo_count: number;
  readonly jobs_total: number;
  readonly jobs_failed_30d: number;
}

export interface AdminAuditItem {
  readonly id: string;
  readonly seq: number;
  readonly created_at: string;
  readonly source: AdminAuditSource;
  readonly actor_label: string;
  readonly action: AdminAction;
  readonly target_type: AdminTargetType;
  readonly target_label: string | null;
  readonly reason_code: string | null;
  readonly reason_text: string | null;
  readonly before_state: Readonly<Record<string, unknown>>;
  readonly after_state: Readonly<Record<string, unknown>>;
  readonly meta: Readonly<Record<string, unknown>>;
}

export interface AdminUserAuthEventSummary {
  readonly event: string;
  readonly created_at: string;
  readonly user_agent_family: string | null;
}

export interface AdminUserDetail extends AdminUserListItem {
  readonly recent_auth_events: readonly AdminUserAuthEventSummary[];
  readonly job_counts: {
    readonly pending: number;
    readonly processing: number;
    readonly completed: number;
    readonly failed: number;
  };
  readonly admin_actions: readonly AdminAuditItem[];
}

export interface AdminPagedResult<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly page_size: number;
  readonly total: number;
}

export interface AdminSetAccountStatusResult {
  readonly changed: boolean;
  readonly previous: AccountStatus;
  readonly current: AccountStatus;
  readonly cancelled_jobs: number;
  readonly audit_id: string | null;
  readonly authSync?: "ok" | "failed" | "skipped";
}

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

export interface AdminAuditVerifyResult {
  readonly ok: boolean;
  readonly checked: number;
  readonly first_bad_seq: number | null;
}
