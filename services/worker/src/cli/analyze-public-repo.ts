import crypto from "node:crypto";
import dns from "node:dns";
import fsp from "node:fs/promises";
import { retrieveCommitArchive, RetrievalError } from "../retrieval/archive.ts";
import { analyzeLocalDirectory, StaticAnalysisError } from "../analysis/run-static-analysis.ts";
import { evaluateQualityScorecard } from "../quality/evaluate.ts";

dns.setDefaultResultOrder("ipv4first");

const MAX_PUBLIC_REPO_KB = 120_000;

interface PublicRepoMeta {
  readonly owner: string;
  readonly name: string;
  readonly fullName: string;
  readonly description: string | null;
  readonly defaultBranch: string;
  readonly commitSha: string;
  readonly commitMessage: string | null;
  readonly htmlUrl: string;
  readonly primaryLanguage: string | null;
  readonly stars: number;
}

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "GitUni-Public-Analyzer",
  };
  const token = process.env.GITHUB_PUBLIC_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function fetchHeadCommitInfo(owner: string, name: string, branch: string, headers: Record<string, string>) {
  const commitRes = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/commits/${encodeURIComponent(branch)}`,
    { headers, signal: AbortSignal.timeout(15_000) },
  );
  if (!commitRes.ok) {
    throw new RetrievalError("COMMIT_NOT_FOUND", `Could not resolve latest commit on branch "${branch}".`, false);
  }
  const commitData = (await commitRes.json()) as { sha?: string; commit?: { message?: string } };
  if (!commitData.sha) {
    throw new RetrievalError("COMMIT_NOT_FOUND", "Repository appears to have no commits on its default branch.", false);
  }
  const firstLine = (commitData.commit?.message ?? "").split(/\r?\n/)[0]?.trim() || null;
  return { commitSha: commitData.sha, commitMessage: firstLine ? firstLine.slice(0, 240) : null };
}

async function fetchPublicRepoMeta(owner: string, name: string): Promise<PublicRepoMeta> {
  const headers = githubHeaders();
  const repoRes = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`, {
    headers,
    signal: AbortSignal.timeout(15_000),
  });
  if (repoRes.status === 404) throw new RetrievalError("REPO_NOT_FOUND", "Repository not found or is private. Sign in to analyze private repositories.", false);
  if (repoRes.status === 403 || repoRes.status === 429) throw new RetrievalError("GITHUB_RATE_LIMITED", "GitHub public API rate limit reached. Sign in with GitHub or retry shortly.", true);
  if (!repoRes.ok) throw new RetrievalError("GITHUB_UNAVAILABLE", `Could not fetch repository metadata from GitHub (${repoRes.status}).`, true);

  const repo = (await repoRes.json()) as {
    private?: boolean; full_name?: string; name?: string; owner?: { login?: string };
    description?: string | null; default_branch?: string; size?: number;
    html_url?: string; language?: string | null; stargazers_count?: number;
  };
  if (repo.private) throw new RetrievalError("REPO_PRIVATE", "Only public GitHub repositories can be analyzed without signing in.", false);
  if ((repo.size ?? 0) > MAX_PUBLIC_REPO_KB) throw new RetrievalError("REPO_TOO_LARGE", "This repository exceeds the 120 MB instant public analysis limit.", false);

  const defaultBranch = repo.default_branch ?? "main";
  const head = await fetchHeadCommitInfo(owner, name, defaultBranch, headers);
  return {
    owner: repo.owner?.login ?? owner, name: repo.name ?? name, fullName: repo.full_name ?? `${owner}/${name}`,
    description: repo.description ?? null, defaultBranch, commitSha: head.commitSha, commitMessage: head.commitMessage,
    htmlUrl: repo.html_url ?? `https://github.com/${owner}/${name}`, primaryLanguage: repo.language ?? null, stars: repo.stargazers_count ?? 0,
  };
}

async function runPublicAnalysis(owner: string, name: string, outputPath: string): Promise<void> {
  const meta = await fetchPublicRepoMeta(owner, name);
  const jobId = `pub-${crypto.randomBytes(6).toString("hex")}`;
  let workDir: string | null = null;
  try {
    const retrieved = await retrieveCommitArchive({
      jobId,
      owner: meta.owner,
      name: meta.name,
      commitSha: meta.commitSha,
      token: process.env.GITHUB_PUBLIC_TOKEN ?? null,
    });
    workDir = retrieved.workDir;
    const analysis = analyzeLocalDirectory(workDir);
    const analyzedFileCount = analysis.fileMetrics.filter((f) => f.parse_status !== "skipped").length;
    if (analyzedFileCount === 0) {
      throw new StaticAnalysisError("NO_SOURCE_FILES", "No analyzable TypeScript or JavaScript source files were found in this repository.", false);
    }
    const scorecard = evaluateQualityScorecard({
      repoMetrics: analysis.repoMetrics,
      repoVector: analysis.dependencyGraph.repoVector,
      analyzedFileCount,
      tooSmall: analysis.discovery.tooSmall,
    });

    const { gnnExportGzip: _dropGzip, ...graphWithoutGzip } = analysis.dependencyGraph;
    void _dropGzip;
    const payload = {
      ok: true,
      meta,
      analyzedAt: new Date().toISOString(),
      analyzedFileCount,
      skippedFileCount: analysis.discovery.skippedFiles.length,
      parseFailureCount: analysis.parseFailureCount,
      tooSmall: analysis.discovery.tooSmall,
      extractorVersion: analysis.extractorVersion,
      configHash: analysis.configHash,
      repoMetrics: analysis.repoMetrics,
      fileMetrics: analysis.fileMetrics,
      symbols: analysis.symbols,
      findings: analysis.findings,
      schema: analysis.schema,
      dependencyGraph: graphWithoutGzip,
      scorecard,
    };
    await fsp.writeFile(outputPath, JSON.stringify(payload), "utf8");
  } finally {
    if (workDir) await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function main(): Promise<void> {
  const [owner, name, outputPath] = process.argv.slice(2);
  if (!owner || !name || !outputPath) {
    process.stderr.write("Usage: analyze-public-repo.ts <owner> <repo> <outputPath>\n");
    process.exit(2);
  }
  try {
    await runPublicAnalysis(owner, name, outputPath);
  } catch (err) {
    const code = err instanceof RetrievalError || err instanceof StaticAnalysisError ? err.code : "ANALYSIS_FAILED";
    const message = err instanceof RetrievalError || err instanceof StaticAnalysisError
      ? err.message
      : "Public repository analysis failed. Verify the repository is a public TypeScript/JavaScript project.";
    await fsp.writeFile(outputPath, JSON.stringify({ ok: false, code, message }), "utf8").catch(() => {});
    process.exit(1);
  }
}

void main();
