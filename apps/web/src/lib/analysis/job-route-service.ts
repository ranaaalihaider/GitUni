import { z } from "zod";
import { getVerifiedUser } from "@/lib/supabase/server";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { getQualityBadgesByJobIds } from "@/lib/quality/service";
import { enqueueAnalysisJob } from "@/lib/repositories/job-service";

const uuidSchema = z.string().uuid();

export interface ServiceFailure {
  readonly ok: false;
  readonly status: number;
  readonly body: Record<string, unknown>;
}

const UNAUTHORIZED: ServiceFailure = {
  ok: false,
  status: 401,
  body: { code: "UNAUTHORIZED", message: "Authentication required." },
};

function invalidId(message: string): ServiceFailure {
  return { ok: false, status: 400, body: { code: "INVALID_ID", message } };
}

interface DeleteRpcResult {
  readonly deleted?: boolean;
  readonly repository_id?: string | null;
  readonly gnn_export_path?: string | null;
}

export type AnalysisJobStatusResult =
  | { readonly ok: true; readonly body: Record<string, unknown> }
  | ServiceFailure;

export async function getAnalysisJobStatus(id: string): Promise<AnalysisJobStatusResult> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return UNAUTHORIZED;
  if (!uuidSchema.safeParse(id).success) return invalidId("Invalid analysis ID.");

  const { data: job } = await supabase
    .from("analysis_jobs")
    .select("id, status, stage, progress, failure_message, finished_at")
    .eq("id", id)
    .maybeSingle();
  if (!job) return { ok: false, status: 404, body: { code: "NOT_FOUND", message: "Analysis job not found." } };

  let qualityBadge = null;
  if (job.status === "completed") {
    const badges = await getQualityBadgesByJobIds([id]).catch(() => ({} as Record<string, unknown>));
    qualityBadge = badges[id] ?? null;
  }
  return { ok: true, body: { ...job, qualityBadge } };
}

export type DeleteAnalysisResult =
  | { readonly ok: true; readonly repositoryId: string | null }
  | ServiceFailure;

export async function deleteAnalysis(id: string): Promise<DeleteAnalysisResult> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return UNAUTHORIZED;
  if (!uuidSchema.safeParse(id).success) return invalidId("Invalid analysis ID.");

  const { data, error } = await supabase.rpc("delete_analysis_commit_data", { p_id: id });
  const result = (data ?? {}) as DeleteRpcResult;
  if (error || !result.deleted) {
    return { ok: false, status: 404, body: { code: "NOT_FOUND", message: "Commit analysis not found or already deleted." } };
  }
  if (result.gnn_export_path) {
    const admin = createServiceSupabaseClient();
    await admin.storage.from("gnn-exports").remove([result.gnn_export_path]).catch(() => {});
  }
  return { ok: true, repositoryId: result.repository_id ?? null };
}

export type RetryAnalysisResult =
  | { readonly ok: true; readonly body: Record<string, unknown> }
  | ServiceFailure;

export async function retryAnalysisJob(id: string): Promise<RetryAnalysisResult> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return UNAUTHORIZED;
  if (!uuidSchema.safeParse(id).success) return invalidId("Invalid job ID.");

  const { data: job } = await supabase
    .from("analysis_jobs")
    .select("id, repository_id, branch, commit_sha, status, is_retriable")
    .eq("id", id)
    .maybeSingle();
  if (!job) return { ok: false, status: 404, body: { code: "NOT_FOUND", message: "Analysis job not found." } };
  if (job.status !== "failed" || !job.is_retriable) {
    return { ok: false, status: 400, body: { code: "NOT_RETRIABLE", message: "Only failed retriable jobs can be retried." } };
  }

  const queued = await enqueueAnalysisJob({
    userId: user.id,
    repositoryId: String(job.repository_id),
    branch: String(job.branch),
    commitSha: String(job.commit_sha),
    trigger: "retry",
    parentJobId: String(job.id),
  });
  if (!queued.ok) return { ok: false, status: queued.status, body: queued.error as unknown as Record<string, unknown> };
  return { ok: true, body: { job: queued.job, deduplicated: queued.deduplicated } };
}
