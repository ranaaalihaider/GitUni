import "server-only";
import type { BranchSummary, CommitSummary } from "@gituni/contracts";
import { classifyGitHubHttpError } from "@/lib/validation/repository";
import { markGitHubConnectionRevoked } from "./connection-store";

interface CacheEntry {
  readonly etag: string | null;
  readonly body: unknown;
  readonly expiresAt: number;
}

const etagCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 60_000;

export class GitHubApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly isRetriable: boolean;
  readonly retryAfterSeconds: number | null;

  constructor(opts: {
    readonly code: string;
    readonly message: string;
    readonly status: number;
    readonly isRetriable: boolean;
    readonly retryAfterSeconds?: number | null;
  }) {
    super(opts.message);
    this.code = opts.code;
    this.status = opts.status;
    this.isRetriable = opts.isRetriable;
    this.retryAfterSeconds = opts.retryAfterSeconds ?? null;
  }
}

export interface GitHubRepoSummary {
  readonly id: number;
  readonly full_name: string;
  readonly name: string;
  readonly owner: { readonly login: string };
  readonly html_url: string;
  readonly private: boolean;
  readonly fork: boolean;
  readonly archived: boolean;
  readonly default_branch: string;
  readonly description: string | null;
  readonly language: string | null;
  readonly size: number;
  readonly updated_at: string;
}

function normalizeHeaders(headers: Headers): Record<string, string | null> {
  return {
    "x-ratelimit-remaining": headers.get("x-ratelimit-remaining"),
    "x-ratelimit-reset": headers.get("x-ratelimit-reset"),
    "retry-after": headers.get("retry-after"),
  };
}

export async function githubGetJson<T>(
  userId: string,
  token: string,
  apiPath: string,
  useCache = true
): Promise<T> {
  const url = `https://api.github.com${apiPath}`;
  const cacheKey = `${userId}:${apiPath}`;
  const cached = useCache ? etagCache.get(cacheKey) : undefined;
  if (cached && cached.expiresAt > Date.now()) {
    return cached.body as T;
  }
  const reqHeaders: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (cached?.etag) reqHeaders["If-None-Match"] = cached.etag;

  const res = await fetchWithRetry(url, reqHeaders);
  if (res.status === 304 && cached) {
    etagCache.set(cacheKey, { ...cached, expiresAt: Date.now() + CACHE_TTL_MS });
    return cached.body as T;
  }
  if (!res.ok) {
    const info = classifyGitHubHttpError(res.status, normalizeHeaders(res.headers));
    if (res.status === 401) await markGitHubConnectionRevoked(userId);
    throw new GitHubApiError({
      code: info.code,
      message: info.message,
      status: res.status,
      isRetriable: info.isRetriable,
      retryAfterSeconds: info.retryAfterSeconds,
    });
  }
  const data = (await res.json()) as T;
  if (useCache) {
    etagCache.set(cacheKey, { etag: res.headers.get("etag"), body: data, expiresAt: Date.now() + CACHE_TTL_MS });
  }
  return data;
}

async function fetchWithRetry(url: string, headers: Record<string, string>): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
      if (res.status < 500 || attempt === 2) return res;
    } catch (err) {
      lastError = err;
      if (attempt === 2) break;
    }
    await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
  }
  throw new GitHubApiError({
    code: "GITHUB_TIMEOUT",
    message: `GitHub API request timed out (${lastError instanceof Error ? lastError.name : "network"}).`,
    status: 504,
    isRetriable: true,
    retryAfterSeconds: 15,
  });
}

export async function listAccessibleRepos(
  userId: string,
  token: string,
  page = 1,
  perPage = 50
): Promise<readonly GitHubRepoSummary[]> {
  const safePage = Math.max(1, Math.min(10, page));
  const safePer = Math.max(1, Math.min(100, perPage));
  return githubGetJson<GitHubRepoSummary[]>(
    userId,
    token,
    `/user/repos?sort=updated&affiliation=owner,collaborator,organization_member&per_page=${safePer}&page=${safePage}`
  );
}

export async function getRepositoryMetadata(
  userId: string,
  token: string,
  owner: string,
  name: string
): Promise<GitHubRepoSummary> {
  return githubGetJson<GitHubRepoSummary>(userId, token, `/repos/${owner}/${name}`, false);
}

export async function listRepositoryBranches(
  userId: string,
  token: string,
  repo: { readonly owner: string; readonly name: string; readonly defaultBranch: string }
): Promise<readonly BranchSummary[]> {
  const rows = await githubGetJson<Array<{ name: string; commit: { sha: string } }>>(
    userId,
    token,
    `/repos/${repo.owner}/${repo.name}/branches?per_page=100`
  );
  return rows.map((b) => ({
    name: b.name,
    headSha: b.commit.sha,
    isDefault: b.name === repo.defaultBranch,
  }));
}

export async function listRepositoryCommits(
  userId: string,
  token: string,
  repo: { readonly owner: string; readonly name: string; readonly branch: string }
): Promise<readonly CommitSummary[]> {
  const rows = await githubGetJson<
    Array<{
      sha: string;
      commit: { message: string; author?: { name?: string; date?: string } };
      parents?: Array<{ sha: string }>;
    }>
  >(
    userId,
    token,
    `/repos/${repo.owner}/${repo.name}/commits?sha=${encodeURIComponent(repo.branch)}&per_page=50`
  );
  return rows.map((c) => ({
    sha: c.sha,
    messageFirstLine: (c.commit.message.split("\n")[0] ?? "").slice(0, 200),
    authorName: c.commit.author?.name ?? "Unknown",
    authoredAt: c.commit.author?.date ?? null,
    parents: (c.parents ?? []).map((p) => p.sha),
  }));
}
