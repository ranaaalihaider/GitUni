import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDecryptedGitHubToken } from "@/lib/github/connection-store";
import { authenticate, listAnalysisJobs } from "@/lib/repositories/api-service";
import { findRepoRef, revalidateAndQueue } from "@/lib/repositories/branches-commits-service";
import { zodToSafeError } from "@/lib/errors/safe-errors";

const uuidSchema = z.string().uuid();
const createJobSchema = z.object({
  branch: z.string().trim().min(1).max(120).optional(),
  commitSha: z.string().regex(/^[0-9a-f]{40}$/).optional(),
  trigger: z.enum(["initial", "reanalysis"]).optional().default("reanalysis"),
});

export async function GET(
  _request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const session = await authenticate();
  if (!session) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });
  }
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ code: "INVALID_ID", message: "Invalid repository ID." }, { status: 400 });
  }
  const jobs = await listAnalysisJobs(session, id);
  return NextResponse.json({ jobs });
}

export async function POST(
  request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const session = await authenticate();
  if (!session) {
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

  const repo = await findRepoRef(session, id);
  if (!repo) {
    return NextResponse.json({ code: "NOT_FOUND", message: "Repository not found." }, { status: 404 });
  }
  const active = await getDecryptedGitHubToken(session.userId);
  if (!active) {
    return NextResponse.json({ code: "GITHUB_NOT_CONNECTED", message: "Reconnect GitHub to run analysis." }, { status: 400 });
  }

  const res = await revalidateAndQueue(session.userId, active, {
    repo,
    branch: parsed.data.branch ?? repo.defaultBranch,
    commitSha: parsed.data.commitSha,
    trigger: parsed.data.trigger,
  });
  return NextResponse.json(res.body, { status: res.status });
}
