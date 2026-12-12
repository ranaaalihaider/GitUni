import { NextResponse, type NextRequest } from "next/server";
import { parsePublicGitHubRepoUrl, runEphemeralPublicAnalysis } from "@/lib/public-analysis/runner";
import { checkPublicAnalyzeRateLimit, toClientPublicAnalysisPayload } from "@/lib/public-analysis/store";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

function extractClientIp(request: NextRequest): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]?.trim() || "local";
  return request.headers.get("x-real-ip") ?? "local";
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { readonly repoUrl?: string; readonly forceRefresh?: boolean } | null;
  const repoUrl = body?.repoUrl ?? "";
  const parsed = parsePublicGitHubRepoUrl(repoUrl);
  if (!parsed) {
    return NextResponse.json(
      { code: "INVALID_REPO_URL", message: "Enter a valid public GitHub repository URL (e.g. https://github.com/owner/repo)." },
      { status: 400 },
    );
  }

  if (!checkPublicAnalyzeRateLimit(extractClientIp(request))) {
    return NextResponse.json(
      { code: "RATE_LIMITED", message: "Too many public repository analyses in a short period. Please wait a few minutes or sign in." },
      { status: 429 },
    );
  }

  const result = await runEphemeralPublicAnalysis(parsed, { forceRefresh: Boolean(body?.forceRefresh) });
  if (!result.ok) {
    return NextResponse.json({ code: result.code, message: result.message }, { status: result.status });
  }

  return NextResponse.json(
    { ...toClientPublicAnalysisPayload(result.entry), fromCache: result.fromCache },
    { headers: { "Cache-Control": "no-store" } },
  );
}
