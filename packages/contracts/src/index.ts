export type ProfileCategory = "student" | "developer" | "recruiter";
export type ProfileVisibility = "private" | "public";
export type AccountStatus = "active" | "disabled";

export type AuthEventType =
  | "signup"
  | "signin_ok"
  | "signin_fail"
  | "oauth_denied"
  | "reset_requested"
  | "reset_completed"
  | "signout"
  | "github_connected"
  | "github_disconnected"
  | "github_revoked"
  | "admin_access_denied";

export type GitHubConnectionStatus = "active" | "revoked" | "disconnected" | "error";
export type RepoValidationStatus = "pending" | "accepted" | "rejected";
export type AnalysisJobStatus = "pending" | "processing" | "completed" | "failed";
export type AnalysisJobTrigger = "initial" | "reanalysis" | "comparison" | "retry";
export type ComparisonStatus = "waiting_for_analysis" | "ready" | "incompatible" | "failed";

export interface UniversityRecord {
  readonly id: string;
  readonly name: string;
  readonly country: string | null;
  readonly is_user_submitted: boolean;
  readonly verified: boolean;
}

export interface ProfileRecord {
  readonly id: string;
  readonly username: string | null;
  readonly display_name: string | null;
  readonly bio: string | null;
  readonly headline: string | null;
  readonly location: string | null;
  readonly website_url: string | null;
  readonly skills: readonly string[];
  readonly category: ProfileCategory | null;
  readonly onboarding_completed: boolean;
  readonly university_id: string | null;
  readonly affiliation_verified: boolean;
  readonly profile_visibility: ProfileVisibility;
  readonly share_university: boolean;
  readonly share_github: boolean;
  readonly share_skills: boolean;
  readonly leaderboard_opt_in: boolean;
  readonly account_status: AccountStatus;
  readonly avatar_url: string | null;
  readonly github_login_cache: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface PublicProfileRecord {
  readonly username: string;
  readonly display_name: string | null;
  readonly category: ProfileCategory;
  readonly bio: string | null;
  readonly headline: string | null;
  readonly location: string | null;
  readonly website_url: string | null;
  readonly avatar_url: string | null;
  readonly skills: readonly string[];
  readonly university_name: string | null;
  readonly affiliation_verified: boolean;
  readonly github_login: string | null;
  readonly created_at: string;
}

export interface GitHubConnectionPublic {
  readonly id: string;
  readonly user_id: string;
  readonly github_user_id: number | null;
  readonly github_login: string | null;
  readonly github_avatar_url: string | null;
  readonly scopes: readonly string[];
  readonly private_access_granted: boolean;
  readonly status: GitHubConnectionStatus;
  readonly connected_at: string | null;
  readonly last_validated_at: string | null;
  readonly disconnected_at: string | null;
}

export interface RepositoryRecord {
  readonly id: string;
  readonly owner_user_id: string;
  readonly github_repo_id: number;
  readonly full_name: string;
  readonly owner_login: string;
  readonly name: string;
  readonly html_url: string;
  readonly is_private: boolean;
  readonly is_fork: boolean;
  readonly is_archived: boolean;
  readonly default_branch: string;
  readonly description: string | null;
  readonly primary_language: string | null;
  readonly size_kb: number;
  readonly validation_status: RepoValidationStatus;
  readonly validation_code: string | null;
  readonly validation_message: string | null;
  readonly validation_details: Readonly<Record<string, unknown>>;
  readonly archived_at: string | null;
  readonly last_commit_sha: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface AnalysisJobRecord {
  readonly id: string;
  readonly repository_id: string;
  readonly user_id: string;
  readonly commit_sha: string;
  readonly branch: string;
  readonly status: AnalysisJobStatus;
  readonly stage: string;
  readonly progress: number;
  readonly trigger: AnalysisJobTrigger;
  readonly parent_job_id: string | null;
  readonly attempt: number;
  readonly failure_code: string | null;
  readonly failure_message: string | null;
  readonly is_retriable: boolean;
  readonly queued_at: string;
  readonly started_at: string | null;
  readonly finished_at: string | null;
  readonly stage_timings: Readonly<Record<string, number>>;
  readonly extractor_version: string;
  readonly created_at: string;
}

export interface CommitSummary {
  readonly sha: string;
  readonly messageFirstLine: string;
  readonly authorName: string;
  readonly authoredAt: string | null;
  readonly parents: readonly string[];
}

export interface BranchSummary {
  readonly name: string;
  readonly headSha: string;
  readonly isDefault: boolean;
}

export interface CommitComparisonRecord {
  readonly id: string;
  readonly user_id: string;
  readonly repository_id: string;
  readonly base_commit_sha: string;
  readonly head_commit_sha: string;
  readonly base_snapshot_id: string | null;
  readonly head_snapshot_id: string | null;
  readonly status: ComparisonStatus;
  readonly reason: string | null;
  readonly created_at: string;
}

export * from "./analysis";
export * from "./graph";
export * from "./diagrams";
export * from "./quality";
export * from "./admin";
export * from "./admin-jobs";
export * from "./notifications";

export interface SafeErrorResponse {
  readonly code: string;
  readonly message: string;
  readonly fieldErrors?: Readonly<Record<string, string>>;
}
