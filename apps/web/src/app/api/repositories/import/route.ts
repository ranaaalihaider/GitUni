import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { RepositoryRecord } from "@gituni/contracts";
import { getVerifiedUser } from "@/lib/supabase/server";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { getDecryptedGitHubToken } from "@/lib/github/connection-store";
import { GitHubApiError } from "@/lib/github/client";
import { validateGitHubRepository } from "@/lib/github/validator";
import { parseGitHubRepoUrl } from "@/lib/validation/repository";
import { enqueueAnalysisJob } from "@/features/repositories/job-service";
import { zodToSafeError } from "@/lib/errors/safe-errors";

const importBodySchema = z.object({
  url: z.string().trim().min(1, "Enter a GitHub repository URL."),
  branch: z.string().trim().max(120).optional(),
  startAnalysis: z.boolean().optional().default(true),
});

export async function POST(request: NextRequest) {
  const { user } = await getVerifiedUser();
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });
  }
  const active = await getDecryptedGitHubToken(user.id);
  if (!active) {
    return NextResponse.json(
      { code: "GITHUB_NOT_CONNECTED", message: "Connect your GitHub account before importing repositories." },
      { status: 400 }
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsedBody = importBodySchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(zodToSafeError(parsedBody.error), { status: 400 });
  }
  const parsedUrl = parseGitHubRepoUrl(parsedBody.data.url);
  if (!parsedUrl.ok) {
    return NextResponse.json(parsedUrl.error, { status: 400 });
  }

  try {
    const validated = await validateGitHubRepository({
      userId: user.id,
      token: active.token,
      privateAccessGranted: active.privateAccessGranted,
      owner: parsedUrl.value.owner,
      name: parsedUrl.value.name,
      branchHint: parsedBody.data.branch ?? parsedUrl.value.branchHint,
    });
    return await persistAndRespond(user.id, validated, parsedBody.data.startAnalysis);
  } catch (err) {
    if (err instanceof GitHubApiError) {
      return NextResponse.json({ code: err.code, message: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { code: "VALIDATION_FAILED", message: "Could not validate repository at this time." },
      { status: 502 }
    );
  }
}

function buildRepoUpsertRow(
  userId: string,
  validated: Awaited<ReturnType<typeof validateGitHubRepository>>
) {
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

async function persistAndRespond(
  userId: string,
  validated: Awaited<ReturnType<typeof validateGitHubRepository>>,
  startAnalysis: boolean
) {
  const admin = createServiceSupabaseClient();
  const { data: repo, error } = await admin
    .from("repositories")
    .upsert(buildRepoUpsertRow(userId, validated), { onConflict: "owner_user_id,github_repo_id" })
    .select("*")
    .single();
  if (error || !repo) {
    return NextResponse.json({ code: "SAVE_FAILED", message: "Could not save repository record." }, { status: 500 });
  }
  if (!validated.eligibility.accepted) {
    return NextResponse.json({ repository: repo as RepositoryRecord, code: validated.eligibility.code, message: validated.eligibility.message }, { status: 422 });
  }
  if (!startAnalysis) {
    return NextResponse.json({ repository: repo as RepositoryRecord, job: null }, { status: 201 });
  }
  const queued = await enqueueAnalysisJob({ userId, repositoryId: String(repo.id), branch: validated.branch, commitSha: validated.commitSha, trigger: "initial" });
  if (!queued.ok) {
    return NextResponse.json({ repository: repo as RepositoryRecord, code: queued.error.code, message: queued.error.message }, { status: queued.status });
  }
  return NextResponse.json({ repository: repo as RepositoryRecord, job: queued.job, deduplicated: queued.deduplicated }, { status: 201 });
}
