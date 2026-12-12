import { NextRequest, NextResponse } from "next/server";
import { authorizeSnapshotFile } from "@/lib/analysis/evidence-route-service";
import { getDecryptedGitHubToken } from "@/lib/github/connection-store";

const MAX_SNIPPET_LINES = 80;

function clampWindow(startRaw: string | null, endRaw: string | null) {
  const parsedStart = Number.parseInt(startRaw ?? "1", 10);
  const startLine = Number.isFinite(parsedStart) && parsedStart >= 1 ? parsedStart : 1;
  const parsedEnd = Number.parseInt(endRaw ?? String(startLine + 39), 10);
  const requestedEnd = Number.isFinite(parsedEnd) && parsedEnd >= startLine ? parsedEnd : startLine + 39;
  return { startLine, endLine: Math.min(requestedEnd, startLine + MAX_SNIPPET_LINES - 1) };
}

async function fetchLiveFileSource(params: {
  readonly owner: string;
  readonly repo: string;
  readonly filePath: string;
  readonly commitSha: string;
  readonly token: string | null;
}): Promise<{ readonly ok: true; readonly content: string } | { readonly ok: false; readonly status: number; readonly message: string }> {
  const encodedPath = params.filePath.split("/").map(encodeURIComponent).join("/");
  const url = `https://api.github.com/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/contents/${encodedPath}?ref=${encodeURIComponent(params.commitSha)}`;
  const headers: Record<string, string> = {
    Accept: "application/vnd.github.raw+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (params.token) headers.Authorization = `Bearer ${params.token}`;
  const res = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!res.ok) {
    const message =
      res.status === 401 || res.status === 403
        ? "GitHub authorization required to read this file. Reconnect GitHub."
        : res.status === 404
          ? "Source file or commit is no longer available on GitHub."
          : "Unable to fetch source snippet from GitHub.";
    return { ok: false, status: res.status === 404 ? 404 : 502, message };
  }
  return { ok: true, content: await res.text() };
}

export async function GET(
  request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> }
) {
  const { id } = await context.params;
  const filePath = request.nextUrl.searchParams.get("path")?.trim() ?? "";
  if (!filePath || filePath.includes("..")) {
    return NextResponse.json({ code: "INVALID_PATH", message: "Valid file path is required." }, { status: 400 });
  }
  const authResult = await authorizeSnapshotFile(id, filePath);
  if (!authResult.ok) {
    return NextResponse.json({ code: authResult.code, message: authResult.message }, { status: authResult.status });
  }
  const authz = authResult.access;

  const activeToken = authz.userId ? await getDecryptedGitHubToken(authz.userId) : null;
  if (authz.isPrivate && !activeToken?.token) {
    return NextResponse.json({ code: "GITHUB_RECONNECT_REQUIRED", message: "Private repository evidence requires an active GitHub connection." }, { status: 403 });
  }
  const fetched = await fetchLiveFileSource({
    owner: authz.owner, repo: authz.repo, filePath, commitSha: authz.commitSha, token: activeToken?.token ?? null,
  });
  if (!fetched.ok) {
    return NextResponse.json({ code: "EVIDENCE_FETCH_FAILED", message: fetched.message }, { status: fetched.status });
  }
  const { startLine, endLine } = clampWindow(request.nextUrl.searchParams.get("start"), request.nextUrl.searchParams.get("end"));
  const allLines = fetched.content.split(/\r?\n/);
  const clampedEnd = Math.min(allLines.length, endLine);
  const lines = allLines.slice(startLine - 1, clampedEnd).map((text, idx) => ({ line: startLine + idx, text }));

  return NextResponse.json(
    { path: filePath, commitSha: authz.commitSha, startLine, endLine: clampedEnd, totalLines: allLines.length, lines },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}
