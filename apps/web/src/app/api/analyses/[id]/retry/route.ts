import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getVerifiedUser } from "@/lib/supabase/server";
import { enqueueAnalysisJob } from "@/features/repositories/job-service";

const uuidSchema = z.string().uuid();

export async function POST(
  _request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> }
) {
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });
  }
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ code: "INVALID_ID", message: "Invalid job ID." }, { status: 400 });
  }

  const { data: job } = await supabase
    .from("analysis_jobs")
    .select("id, repository_id, branch, commit_sha, status, is_retriable")
    .eq("id", id)
    .maybeSingle();

  if (!job) {
    return NextResponse.json({ code: "NOT_FOUND", message: "Analysis job not found." }, { status: 404 });
  }
  if (job.status !== "failed" || !job.is_retriable) {
    return NextResponse.json(
      { code: "NOT_RETRIABLE", message: "Only failed retriable jobs can be retried." },
      { status: 400 }
    );
  }

  const queued = await enqueueAnalysisJob({
    userId: user.id,
    repositoryId: String(job.repository_id),
    branch: String(job.branch),
    commitSha: String(job.commit_sha),
    trigger: "retry",
    parentJobId: String(job.id),
  });

  if (!queued.ok) return NextResponse.json(queued.error, { status: queued.status });
  return NextResponse.json({ job: queued.job, deduplicated: queued.deduplicated }, { status: 201 });
}
