import { NextResponse, type NextRequest } from "next/server";
import { getVerifiedUser } from "@/lib/supabase/server";
import { getDecryptedGitHubToken } from "@/lib/github/connection-store";
import { GitHubApiError, listAccessibleRepos } from "@/lib/github/client";

export async function GET(request: NextRequest) {
  const { user } = await getVerifiedUser();
  if (!user) {
    return NextResponse.json(
      { code: "UNAUTHORIZED", message: "Authentication required." },
      { status: 401 }
    );
  }
  const active = await getDecryptedGitHubToken(user.id);
  if (!active) {
    return NextResponse.json(
      { code: "GITHUB_NOT_CONNECTED", message: "Connect your GitHub account first." },
      { status: 400 }
    );
  }

  const page = Number(request.nextUrl.searchParams.get("page") ?? "1") || 1;
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().toLowerCase();

  try {
    const repos = await listAccessibleRepos(user.id, active.token, page, 50);
    const filtered = q
      ? repos.filter((r) => r.full_name.toLowerCase().includes(q) || (r.description ?? "").toLowerCase().includes(q))
      : repos;
    return NextResponse.json({
      repositories: filtered.map((r) => ({
        githubRepoId: r.id,
        fullName: r.full_name,
        ownerLogin: r.owner.login,
        name: r.name,
        htmlUrl: r.html_url,
        isPrivate: r.private,
        defaultBranch: r.default_branch,
        description: r.description,
        primaryLanguage: r.language,
        sizeKb: r.size,
        updatedAt: r.updated_at,
      })),
      privateAccessGranted: active.privateAccessGranted,
      page,
    });
  } catch (err) {
    if (err instanceof GitHubApiError) {
      return NextResponse.json({ code: err.code, message: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { code: "GITHUB_UNAVAILABLE", message: "Could not load repositories from GitHub." },
      { status: 502 }
    );
  }
}
