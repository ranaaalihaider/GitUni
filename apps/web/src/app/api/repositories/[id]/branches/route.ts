import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getVerifiedUser } from "@/lib/supabase/server";
import { getDecryptedGitHubToken } from "@/lib/github/connection-store";
import { GitHubApiError, listRepositoryBranches } from "@/lib/github/client";

const uuidSchema = z.string().uuid();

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

  const { data: repo } = await supabase
    .from("repositories")
    .select("owner_login, name, default_branch")
    .eq("id", id)
    .maybeSingle();

  if (!repo) {
    return NextResponse.json({ code: "NOT_FOUND", message: "Repository not found." }, { status: 404 });
  }
  const active = await getDecryptedGitHubToken(user.id);
  if (!active) {
    return NextResponse.json({ code: "GITHUB_NOT_CONNECTED", message: "Reconnect GitHub to fetch branches." }, { status: 400 });
  }
  try {
    const branches = await listRepositoryBranches(user.id, active.token, {
      owner: String(repo.owner_login),
      name: String(repo.name),
      defaultBranch: String(repo.default_branch),
    });
    return NextResponse.json({ branches });
  } catch (err) {
    if (err instanceof GitHubApiError) {
      return NextResponse.json({ code: err.code, message: err.message }, { status: err.status });
    }
    return NextResponse.json({ code: "GITHUB_UNAVAILABLE", message: "Could not fetch branches." }, { status: 502 });
  }
}
