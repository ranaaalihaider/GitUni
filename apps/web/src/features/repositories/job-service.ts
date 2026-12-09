import "server-only";
import type { AnalysisJobRecord, AnalysisJobTrigger, SafeErrorResponse } from "@gituni/contracts";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { logSafeError } from "@/lib/errors/redaction";

const MAX_ACTIVE_JOBS_PER_USER = 2;
const MAX_DAILY_JOBS_PER_USER = 20;

export type EnqueueJobResult =
  | { readonly ok: true; readonly job: AnalysisJobRecord; readonly deduplicated: boolean }
  | { readonly ok: false; readonly status: number; readonly error: SafeErrorResponse };

export async function enqueueAnalysisJob(params: {
  readonly userId: string;
  readonly repositoryId: string;
  readonly branch: string;
  readonly commitSha: string;
  readonly trigger: AnalysisJobTrigger;
  readonly parentJobId?: string | null;
}): Promise<EnqueueJobResult> {
  const admin = createServiceSupabaseClient();

  const { data: repo } = await admin
    .from("repositories")
    .select("id, owner_user_id, validation_status, validation_message")
    .eq("id", params.repositoryId)
    .maybeSingle();

  if (!repo || repo.owner_user_id !== params.userId) {
    return {
      ok: false,
      status: 404,
      error: { code: "NOT_FOUND", message: "Repository not found." },
    };
  }
  if (repo.validation_status !== "accepted") {
    return {
      ok: false,
      status: 400,
      error: {
        code: "REPOSITORY_NOT_VALIDATED",
        message: String(repo.validation_message ?? "Repository failed Next.js + TypeScript validation."),
      },
    };
  }

  const { data: existingActive } = await admin
    .from("analysis_jobs")
    .select("*")
    .eq("repository_id", params.repositoryId)
    .eq("commit_sha", params.commitSha)
    .in("status", ["pending", "processing"])
    .maybeSingle();

  if (existingActive) {
    return { ok: true, job: existingActive as AnalysisJobRecord, deduplicated: true };
  }

  const quotaErr = await checkUserQuotas(admin, params.userId);
  if (quotaErr) return { ok: false, status: 429, error: quotaErr };
  return insertPendingJob(admin, params);
}

async function insertPendingJob(
  admin: ReturnType<typeof createServiceSupabaseClient>,
  params: {
    readonly userId: string;
    readonly repositoryId: string;
    readonly branch: string;
    readonly commitSha: string;
    readonly trigger: AnalysisJobTrigger;
    readonly parentJobId?: string | null;
  }
): Promise<EnqueueJobResult> {
  const { data: created, error } = await admin
    .from("analysis_jobs")
    .insert({
      repository_id: params.repositoryId,
      user_id: params.userId,
      commit_sha: params.commitSha,
      branch: params.branch,
      trigger: params.trigger,
      parent_job_id: params.parentJobId ?? null,
      status: "pending",
      stage: "queued",
      progress: 0,
    })
    .select("*")
    .single();
  if (error || !created) {
    logSafeError("enqueueAnalysisJob", error?.code ?? "INSERT_FAILED", error?.message);
    return { ok: false, status: 500, error: { code: "JOB_ENQUEUE_FAILED", message: "Could not enqueue analysis job." } };
  }
  return { ok: true, job: created as AnalysisJobRecord, deduplicated: false };
}

async function checkUserQuotas(
  admin: ReturnType<typeof createServiceSupabaseClient>,
  userId: string
): Promise<SafeErrorResponse | null> {
  const { count: activeCount } = await admin
    .from("analysis_jobs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .in("status", ["pending", "processing"]);

  if ((activeCount ?? 0) >= MAX_ACTIVE_JOBS_PER_USER) {
    return {
      code: "QUOTA_EXCEEDED",
      message: `Maximum ${MAX_ACTIVE_JOBS_PER_USER} concurrent analyses allowed. Wait for an active job to finish.`,
    };
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count: dailyCount } = await admin
    .from("analysis_jobs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", since);

  if ((dailyCount ?? 0) >= MAX_DAILY_JOBS_PER_USER) {
    return {
      code: "QUOTA_EXCEEDED",
      message: `Daily analysis limit (${MAX_DAILY_JOBS_PER_USER}) reached. Please try again tomorrow.`,
    };
  }
  return null;
}
