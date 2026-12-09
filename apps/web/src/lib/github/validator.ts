import "server-only";
import {
  evaluateRepositoryEligibility,
  type EligibilityOutcome,
  type RepoPackageSummary,
} from "@/lib/validation/repository";
import {
  GitHubApiError,
  getRepositoryMetadata,
  githubGetJson,
  type GitHubRepoSummary,
} from "./client";

interface GitTreeResponse {
  readonly sha: string;
  readonly truncated: boolean;
  readonly tree: ReadonlyArray<{ readonly path: string; readonly type: string }>;
}

interface PackageJsonShape {
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
}

function inspectPackageJson(filePath: string, rawText: string): RepoPackageSummary {
  try {
    const parsed = JSON.parse(rawText) as PackageJsonShape;
    const allDeps = {
      ...parsed.peerDependencies,
      ...parsed.devDependencies,
      ...parsed.dependencies,
    };
    const nextVersion = allDeps.next ?? null;
    return {
      path: filePath,
      hasNext: Boolean(nextVersion),
      hasTypeScriptDep: Boolean(allDeps.typescript),
      nextVersion,
    };
  } catch {
    return { path: filePath, hasNext: false, hasTypeScriptDep: false, nextVersion: null };
  }
}

async function readRepoFileText(
  userId: string,
  token: string,
  ref: { readonly owner: string; readonly name: string; readonly path: string; readonly sha: string }
): Promise<string | null> {
  try {
    const file = await githubGetJson<{ content?: string; encoding?: string }>(
      userId,
      token,
      `/repos/${ref.owner}/${ref.name}/contents/${ref.path}?ref=${ref.sha}`,
      false
    );
    if (!file.content || file.encoding !== "base64") return null;
    return Buffer.from(file.content, "base64").toString("utf8");
  } catch {
    return null;
  }
}

export interface ValidatedRepositoryResult {
  readonly meta: GitHubRepoSummary;
  readonly commitSha: string;
  readonly branch: string;
  readonly eligibility: EligibilityOutcome;
}

export async function validateGitHubRepository(params: {
  readonly userId: string;
  readonly token: string;
  readonly privateAccessGranted: boolean;
  readonly owner: string;
  readonly name: string;
  readonly branchHint?: string | null;
}): Promise<ValidatedRepositoryResult> {
  const meta = await getRepositoryMetadata(params.userId, params.token, params.owner, params.name);
  if (meta.private && !params.privateAccessGranted) {
    throw new GitHubApiError({
      code: "REPO_NOT_FOUND_OR_INACCESSIBLE",
      message: "Repository not found or you do not have access. For private repositories, enable private access.",
      status: 403,
      isRetriable: false,
    });
  }
  const branch = params.branchHint || meta.default_branch;
  const commit = await githubGetJson<{ sha: string }>(
    params.userId,
    params.token,
    `/repos/${meta.owner.login}/${meta.name}/commits/${encodeURIComponent(branch)}`,
    false
  );
  const tree = await githubGetJson<GitTreeResponse>(
    params.userId,
    params.token,
    `/repos/${meta.owner.login}/${meta.name}/git/trees/${commit.sha}?recursive=1`,
    false
  );
  const blobPaths = tree.tree.filter((t) => t.type === "blob").map((t) => t.path);
  const packages = await scanPackageSummaries(params.userId, params.token, {
    owner: meta.owner.login,
    name: meta.name,
    sha: commit.sha,
    blobPaths,
  });
  const eligibility = evaluateRepositoryEligibility({ sizeKb: meta.size, treePaths: blobPaths, packages });
  return { meta, commitSha: commit.sha, branch, eligibility };
}

async function scanPackageSummaries(
  userId: string,
  token: string,
  ctx: { readonly owner: string; readonly name: string; readonly sha: string; readonly blobPaths: readonly string[] }
): Promise<readonly RepoPackageSummary[]> {
  const pkgPaths = ctx.blobPaths
    .filter((p) => p === "package.json" || /^((apps|packages)\/[^/]+\/)package\.json$/.test(p))
    .slice(0, 10);
  const packages: RepoPackageSummary[] = [];
  for (const pkgPath of pkgPaths) {
    const content = await readRepoFileText(userId, token, {
      owner: ctx.owner,
      name: ctx.name,
      path: pkgPath,
      sha: ctx.sha,
    });
    if (content) packages.push(inspectPackageJson(pkgPath, content));
  }
  return packages;
}
