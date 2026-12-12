import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDecryptedGitHubToken } from "@/lib/github/connection-store";
import { authenticate } from "@/lib/repositories/api-service";
import { fetchBranches, findRepoRef } from "@/lib/repositories/branches-commits-service";

const uuidSchema = z.string().uuid();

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

  const repo = await findRepoRef(session, id);
  if (!repo) {
    return NextResponse.json({ code: "NOT_FOUND", message: "Repository not found." }, { status: 404 });
  }
  const active = await getDecryptedGitHubToken(session.userId);
  if (!active) {
    return NextResponse.json({ code: "GITHUB_NOT_CONNECTED", message: "Reconnect GitHub to fetch branches." }, { status: 400 });
  }

  const res = await fetchBranches(session.userId, active.token, repo);
  return NextResponse.json(res.body, { status: res.status });
}
