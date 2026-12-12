import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { GitHubApiError, githubGetJson, listRepositoryBranches, listRepositoryCommits } from "@/lib/github/client";
import { validateGitHubRepository } from "@/lib/github/validator";
import { enqueueAnalysisJob } from "@/lib/repositories/job-service";
import type { ApiSession, HttpResult } from "@/lib/repositories/api-service";

export interface RepoRef {
  readonly id: string;
  readonly owner: string;
  readonly name: string;
  readonly defaultBranch: string;
}

export async function findRepoRef(session: ApiSession, id: string): Promise<RepoRef | null> {
  const { data: repo } = await session.db
    .from("repositories")
    .select("id, owner_login, name, default_branch")
    .eq("id", id)
    .maybeSingle();
  if (!repo) return null;
  return { id: String(repo.id), owner: String(repo.owner_login), name: String(repo.name), defaultBranch: String(repo.default_branch) };
}

function githubErrorResult(err: unknown, fallbackCode: string, fallbackMessage: string): HttpResult {
  if (err instanceof GitHubApiError) {
    return { status: err.status, body: { code: err.code, message: err.message } };
  }
  return { status: 502, body: { code: fallbackCode, message: fallbackMessage } };
}

export async function fetchBranches(userId: string, token: string, repo: RepoRef): Promise<HttpResult> {
  try {
    const branches = await listRepositoryBranches(userId, token, {
      owner: repo.owner,
      name: repo.name,
      defaultBranch: repo.defaultBranch,
    });
    return { status: 200, body: { branches } };
  } catch (err) {
    return githubErrorResult(err, "GITHUB_UNAVAILABLE", "Could not fetch branches.");
  }
}

async function cacheCommits(
  repositoryId: string,
  branch: string,
  commits: Awaited<ReturnType<typeof listRepositoryCommits>>,
) {
  if (commits.length === 0) return;
  const admin = createServiceSupabaseClient();
  await admin.from("repository_commits").upsert(
    commits.map((c) => ({
      repository_id: repositoryId,
      sha: c.sha,
      branch_hint: branch,
      message_first_line: c.messageFirstLine,
      author_name: c.authorName,
      authored_at: c.authoredAt,
      parents: [...c.parents],
    })),
    { onConflict: "repository_id,sha" },
  );
}

export async function fetchAndCacheCommits(
  userId: string,
  token: string,
  repo: RepoRef,
  branch: string,
): Promise<HttpResult> {
  try {
    const commits = await listRepositoryCommits(userId, token, { owner: repo.owner, name: repo.name, branch });
    await cacheCommits(repo.id, branch, commits);
    return { status: 200, body: { branch, commits } };
  } catch (err) {
    return githubErrorResult(err, "GITHUB_UNAVAILABLE", "Could not fetch commits.");
  }
}

export interface ReanalysisRequest {
  readonly repo: RepoRef;
  readonly branch: string;
  readonly commitSha?: string;
  readonly trigger: "initial" | "reanalysis";
}

async function resolvePinnedSha(
  userId: string,
  token: string,
  req: ReanalysisRequest,
  validatedSha: string,
): Promise<string> {
  if (!req.commitSha) return validatedSha;
  const path = `/repos/${req.repo.owner}/${req.repo.name}/commits/${req.commitSha}`;
  return (await githubGetJson<{ sha: string }>(userId, token, path, false)).sha;
}

async function updateRepoValidation(
  repoId: string,
  validated: Awaited<ReturnType<typeof validateGitHubRepository>>,
  pinnedSha: string,
) {
  const admin = createServiceSupabaseClient();
  await admin.from("repositories").update({
    validation_status: validated.eligibility.accepted ? "accepted" : "rejected",
    validation_code: validated.eligibility.code,
    validation_message: validated.eligibility.message,
    validation_details: validated.eligibility.details,
    last_commit_sha: pinnedSha,
    updated_at: new Date().toISOString(),
  }).eq("id", repoId);
}

export async function revalidateAndQueue(
  userId: string,
  active: { readonly token: string; readonly privateAccessGranted: boolean },
  req: ReanalysisRequest,
): Promise<HttpResult> {
  try {
    const validated = await validateGitHubRepository({
      userId,
      token: active.token,
      privateAccessGranted: active.privateAccessGranted,
      owner: req.repo.owner,
      name: req.repo.name,
      branchHint: req.branch,
    });
    const pinnedSha = await resolvePinnedSha(userId, active.token, req, validated.commitSha);
    await updateRepoValidation(req.repo.id, validated, pinnedSha);
    if (!validated.eligibility.accepted) {
      return { status: 422, body: { code: validated.eligibility.code, message: validated.eligibility.message } };
    }
    const queued = await enqueueAnalysisJob({ userId, repositoryId: req.repo.id, branch: req.branch, commitSha: pinnedSha, trigger: req.trigger });
    return queued.ok
      ? { status: 201, body: { job: queued.job, deduplicated: queued.deduplicated } }
      : { status: queued.status, body: queued.error };
  } catch (err) {
    return githubErrorResult(err, "REANALYSIS_FAILED", "Could not start reanalysis.");
  }
}
