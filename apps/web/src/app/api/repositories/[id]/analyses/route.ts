import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getVerifiedUser } from "@/lib/supabase/server";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { getDecryptedGitHubToken } from "@/lib/github/connection-store";
import { GitHubApiError, githubGetJson } from "@/lib/github/client";
import { validateGitHubRepository } from "@/lib/github/validator";
import { enqueueAnalysisJob } from "@/features/repositories/job-service";
import { zodToSafeError } from "@/lib/errors/safe-errors";

const uuidSchema = z.string().uuid();
const createJobSchema = z.object({
  branch: z.string().trim().min(1).max(120).optional(),
  commitSha: z.string().regex(/^[0-9a-f]{40}$/).optional(),
  trigger: z.enum(["initial", "reanalysis"]).optional().default("reanalysis"),
});

export async function GET(
  _request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> }
) {
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });
  }
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ code: "INVALID_ID", message: "Invalid repository ID." }, { status: 400 });
  }
  const { data: jobs } = await supabase
    .from("analysis_jobs")
    .select("*")
    .eq("repository_id", id)
    .order("created_at", { ascending: false })
    .limit(30);

  return NextResponse.json({ jobs: jobs ?? [] });
}

export async function POST(
  request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> }
) {
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });
  }
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ code: "INVALID_ID", message: "Invalid repository ID." }, { status: 400 });
  }
  const parsed = createJobSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(zodToSafeError(parsed.error), { status: 400 });
  }

  const { data: repo } = await supabase
    .from("repositories")
    .select("id, owner_login, name, default_branch")
    .eq("id", id)
    .maybeSingle();

  if (!repo) {
    return NextResponse.json({ code: "NOT_FOUND", message: "Repository not found." }, { status: 404 });
  }
  const active = await getDecryptedGitHubToken(user.id);
  if (!active) {
    return NextResponse.json({ code: "GITHUB_NOT_CONNECTED", message: "Reconnect GitHub to run analysis." }, { status: 400 });
  }

  return await revalidateAndQueue(user.id, active, {
    repoId: String(repo.id),
    owner: String(repo.owner_login),
    name: String(repo.name),
    branch: parsed.data.branch ?? String(repo.default_branch),
    commitSha: parsed.data.commitSha,
    trigger: parsed.data.trigger,
  });
}

async function revalidateAndQueue(
  userId: string,
  active: { readonly token: string; readonly privateAccessGranted: boolean },
  req: { readonly repoId: string; readonly owner: string; readonly name: string; readonly branch: string; readonly commitSha?: string; readonly trigger: "initial" | "reanalysis" }
) {
  try {
    const validated = await validateGitHubRepository({ userId, token: active.token, privateAccessGranted: active.privateAccessGranted, owner: req.owner, name: req.name, branchHint: req.branch });
    const pinnedSha = req.commitSha
      ? (await githubGetJson<{ sha: string }>(userId, active.token, `/repos/${req.owner}/${req.name}/commits/${req.commitSha}`, false)).sha
      : validated.commitSha;
    const admin = createServiceSupabaseClient();
    await admin.from("repositories").update({
      validation_status: validated.eligibility.accepted ? "accepted" : "rejected",
      validation_code: validated.eligibility.code,
      validation_message: validated.eligibility.message,
      validation_details: validated.eligibility.details,
      last_commit_sha: pinnedSha,
      updated_at: new Date().toISOString(),
    }).eq("id", req.repoId);
    if (!validated.eligibility.accepted) {
      return NextResponse.json({ code: validated.eligibility.code, message: validated.eligibility.message }, { status: 422 });
    }
    const queued = await enqueueAnalysisJob({ userId, repositoryId: req.repoId, branch: req.branch, commitSha: pinnedSha, trigger: req.trigger });
    return queued.ok
      ? NextResponse.json({ job: queued.job, deduplicated: queued.deduplicated }, { status: 201 })
      : NextResponse.json(queued.error, { status: queued.status });
  } catch (err) {
    return err instanceof GitHubApiError
      ? NextResponse.json({ code: err.code, message: err.message }, { status: err.status })
      : NextResponse.json({ code: "REANALYSIS_FAILED", message: "Could not start reanalysis." }, { status: 502 });
  }
}
