import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getVerifiedUser } from "@/lib/supabase/server";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { enqueueAnalysisJob } from "@/features/repositories/job-service";
import { zodToSafeError } from "@/lib/errors/safe-errors";

const comparisonSchema = z
  .object({
    repositoryId: z.string().uuid(),
    branch: z.string().trim().min(1).max(120),
    baseCommitSha: z.string().regex(/^[0-9a-f]{40}$/, "Base commit must be a 40-char SHA."),
    headCommitSha: z.string().regex(/^[0-9a-f]{40}$/, "Head commit must be a 40-char SHA."),
  })
  .refine((v) => v.baseCommitSha !== v.headCommitSha, {
    path: ["headCommitSha"],
    message: "Select two different commits to compare.",
  });

export async function GET() {
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });
  }
  const { data } = await supabase
    .from("commit_comparisons")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(30);
  return NextResponse.json({ comparisons: data ?? [] });
}

export async function POST(request: NextRequest) {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });
  const parsed = comparisonSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json(zodToSafeError(parsed.error), { status: 400 });

  const { repositoryId, branch, baseCommitSha, headCommitSha } = parsed.data;
  const { data: repo } = await supabase.from("repositories").select("id, validation_status").eq("id", repositoryId).maybeSingle();
  if (!repo) return NextResponse.json({ code: "NOT_FOUND", message: "Repository not found." }, { status: 404 });
  if (repo.validation_status !== "accepted") {
    return NextResponse.json({ code: "REPOSITORY_NOT_VALIDATED", message: "Repository must pass validation before comparing commits." }, { status: 400 });
  }
  return createComparisonAndQueue(user.id, { repositoryId, branch, baseCommitSha, headCommitSha });
}

async function findLatestSnapshotId(admin: ReturnType<typeof createServiceSupabaseClient>, repoId: string, commitSha: string): Promise<string | null> {
  const { data } = await admin
    .from("analysis_snapshots")
    .select("id")
    .eq("repository_id", repoId)
    .eq("commit_sha", commitSha)
    .order("completed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.id ? String(data.id) : null;
}

async function createComparisonAndQueue(
  userId: string,
  input: { readonly repositoryId: string; readonly branch: string; readonly baseCommitSha: string; readonly headCommitSha: string }
) {
  const admin = createServiceSupabaseClient();
  const [existingBaseId, existingHeadId] = await Promise.all([
    findLatestSnapshotId(admin, input.repositoryId, input.baseCommitSha),
    findLatestSnapshotId(admin, input.repositoryId, input.headCommitSha),
  ]);
  const bothReady = Boolean(existingBaseId && existingHeadId);
  const { data: comparison, error } = await admin
    .from("commit_comparisons")
    .upsert(
      {
        user_id: userId,
        repository_id: input.repositoryId,
        base_commit_sha: input.baseCommitSha,
        head_commit_sha: input.headCommitSha,
        base_snapshot_id: existingBaseId,
        head_snapshot_id: existingHeadId,
        status: bothReady ? "ready" : "waiting_for_analysis",
      },
      { onConflict: "repository_id,base_commit_sha,head_commit_sha,user_id" }
    )
    .select("*")
    .single();
  if (error || !comparison) {
    return NextResponse.json({ code: "COMPARISON_FAILED", message: "Could not create commit comparison." }, { status: 500 });
  }
  const [baseJob, headJob] = await Promise.all([
    existingBaseId ? Promise.resolve(null) : enqueueAnalysisJob({ userId, repositoryId: input.repositoryId, branch: input.branch, commitSha: input.baseCommitSha, trigger: "comparison" }),
    existingHeadId ? Promise.resolve(null) : enqueueAnalysisJob({ userId, repositoryId: input.repositoryId, branch: input.branch, commitSha: input.headCommitSha, trigger: "comparison" }),
  ]);
  return NextResponse.json({ comparison, baseJob: baseJob?.ok ? baseJob.job : null, headJob: headJob?.ok ? headJob.job : null }, { status: 201 });
}
