import type { RepositoryRecord } from "@gituni/contracts";
import { getVerifiedUser } from "@/lib/supabase/server";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import type { validateGitHubRepository } from "@/lib/github/validator";
import { enqueueAnalysisJob } from "@/lib/repositories/job-service";

export type DbClient = Awaited<ReturnType<typeof getVerifiedUser>>["supabase"];

export interface ApiSession {
  readonly userId: string;
  readonly db: DbClient;
}

/** Plain HTTP-shaped result; the route maps it onto a NextResponse. */
export interface HttpResult {
  readonly status: number;
  readonly body: unknown;
}

type ValidatedRepo = Awaited<ReturnType<typeof validateGitHubRepository>>;

export async function authenticate(): Promise<ApiSession | null> {
  const { supabase, user } = await getVerifiedUser();
  return user ? { userId: user.id, db: supabase } : null;
}

function buildRepoUpsertRow(userId: string, validated: ValidatedRepo) {
  const { meta, commitSha, eligibility } = validated;
  return {
    owner_user_id: userId,
    github_repo_id: meta.id,
    full_name: meta.full_name,
    owner_login: meta.owner.login,
    name: meta.name,
    html_url: meta.html_url,
    is_private: meta.private,
    is_fork: meta.fork,
    is_archived: meta.archived,
    default_branch: meta.default_branch,
    description: meta.description,
    primary_language: meta.language,
    size_kb: meta.size,
    validation_status: eligibility.accepted ? "accepted" : "rejected",
    validation_code: eligibility.code,
    validation_message: eligibility.message,
    validation_details: eligibility.details,
    archived_at: null,
    last_commit_sha: commitSha,
    updated_at: new Date().toISOString(),
  };
}

async function upsertRepository(userId: string, validated: ValidatedRepo) {
  const admin = createServiceSupabaseClient();
  const { data: repo, error } = await admin
    .from("repositories")
    .upsert(buildRepoUpsertRow(userId, validated), { onConflict: "owner_user_id,github_repo_id" })
    .select("*")
    .single();
  return error || !repo ? null : (repo as RepositoryRecord);
}

export async function saveImportedRepository(
  userId: string,
  validated: ValidatedRepo,
  startAnalysis: boolean,
): Promise<HttpResult> {
  const repo = await upsertRepository(userId, validated);
  if (!repo) {
    return { status: 500, body: { code: "SAVE_FAILED", message: "Could not save repository record." } };
  }
  if (!validated.eligibility.accepted) {
    return { status: 422, body: { repository: repo, code: validated.eligibility.code, message: validated.eligibility.message } };
  }
  if (!startAnalysis) return { status: 201, body: { repository: repo, job: null } };
  const queued = await enqueueAnalysisJob({
    userId,
    repositoryId: String(repo.id),
    branch: validated.branch,
    commitSha: validated.commitSha,
    trigger: "initial",
  });
  if (!queued.ok) {
    return { status: queued.status, body: { repository: repo, code: queued.error.code, message: queued.error.message } };
  }
  return { status: 201, body: { repository: repo, job: queued.job, deduplicated: queued.deduplicated } };
}

export async function setRepositoryArchived(session: ApiSession, id: string, archived: boolean) {
  const archivedAt = archived ? new Date().toISOString() : null;
  const { data, error } = await session.db
    .from("repositories")
    .update({ archived_at: archivedAt })
    .eq("id", id)
    .select("id, archived_at")
    .maybeSingle();
  return error || !data ? null : data;
}

export async function deleteRepositoryData(session: ApiSession, id: string): Promise<boolean> {
  const { data: deleted, error } = await session.db.rpc("delete_repository_data", { p_repo_id: id });
  return !(error || !deleted);
}

export async function listAnalysisJobs(session: ApiSession, id: string) {
  const { data: jobs } = await session.db
    .from("analysis_jobs")
    .select("*")
    .eq("repository_id", id)
    .order("created_at", { ascending: false })
    .limit(30);
  return jobs ?? [];
}
