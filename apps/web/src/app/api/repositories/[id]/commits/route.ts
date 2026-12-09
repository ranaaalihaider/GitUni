import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getVerifiedUser } from "@/lib/supabase/server";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { getDecryptedGitHubToken } from "@/lib/github/connection-store";
import { GitHubApiError, listRepositoryCommits } from "@/lib/github/client";

const uuidSchema = z.string().uuid();

export async function GET(
  request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> }
) {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return NextResponse.json({ code: "INVALID_ID", message: "Invalid repository ID." }, { status: 400 });

  const { data: repo } = await supabase.from("repositories").select("owner_login, name, default_branch").eq("id", id).maybeSingle();
  if (!repo) return NextResponse.json({ code: "NOT_FOUND", message: "Repository not found." }, { status: 404 });
  const branch = (request.nextUrl.searchParams.get("branch") ?? String(repo.default_branch)).trim();
  const active = await getDecryptedGitHubToken(user.id);
  if (!active) return NextResponse.json({ code: "GITHUB_NOT_CONNECTED", message: "Reconnect GitHub to fetch commits." }, { status: 400 });

  try {
    const commits = await listRepositoryCommits(user.id, active.token, { owner: String(repo.owner_login), name: String(repo.name), branch });
    await cacheCommits(id, branch, commits);
    return NextResponse.json({ branch, commits });
  } catch (err) {
    return err instanceof GitHubApiError
      ? NextResponse.json({ code: err.code, message: err.message }, { status: err.status })
      : NextResponse.json({ code: "GITHUB_UNAVAILABLE", message: "Could not fetch commits." }, { status: 502 });
  }
}

async function cacheCommits(
  repositoryId: string,
  branch: string,
  commits: Awaited<ReturnType<typeof listRepositoryCommits>>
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
    { onConflict: "repository_id,sha" }
  );
}
