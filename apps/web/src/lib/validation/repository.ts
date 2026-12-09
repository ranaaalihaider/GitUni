import type { SafeErrorResponse } from "@gituni/contracts";

const GITHUB_URL_REGEX =
  /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)\/([A-Za-z0-9._-]{1,100})(?:\.git)?(?:\/(?:tree\/([^/?#]+))?.*)?$/;

const SOURCE_EXT_REGEX = /\.(ts|tsx|js|jsx|mjs)$/i;
const TS_EXT_REGEX = /\.(ts|tsx)$/i;
const EXCLUDED_SEGMENT_REGEX =
  /(^|\/)(node_modules|\.next|dist|build|coverage|\.git|out|\.turbo|\.vercel|\.cache)(\/|$)/;

export interface ParsedGitHubUrl {
  readonly owner: string;
  readonly name: string;
  readonly fullName: string;
  readonly normalizedUrl: string;
  readonly branchHint: string | null;
}

export function parseGitHubRepoUrl(
  raw: string
): { readonly ok: true; readonly value: ParsedGitHubUrl } | { readonly ok: false; readonly error: SafeErrorResponse } {
  const trimmed = raw.trim().replace(/\/+$/, "");
  const match = GITHUB_URL_REGEX.exec(trimmed);
  if (!match || !match[1] || !match[2]) {
    return {
      ok: false,
      error: {
        code: "INVALID_URL",
        message: "Enter a GitHub repository URL like https://github.com/owner/name",
      },
    };
  }
  const owner = match[1];
  const name = match[2].replace(/\.git$/i, "");
  if (name === "." || name === ".." || name.includes("..")) {
    return {
      ok: false,
      error: {
        code: "INVALID_URL",
        message: "Enter a GitHub repository URL like https://github.com/owner/name",
      },
    };
  }
  return {
    ok: true,
    value: {
      owner,
      name,
      fullName: `${owner}/${name}`,
      normalizedUrl: `https://github.com/${owner}/${name}`,
      branchHint: match[3] ? decodeURIComponent(match[3]) : null,
    },
  };
}

export interface RateLimitClassification {
  readonly code: string;
  readonly message: string;
  readonly isRetriable: boolean;
  readonly retryAfterSeconds: number | null;
}

export function classifyGitHubHttpError(
  status: number,
  headers: Readonly<Record<string, string | null | undefined>>
): RateLimitClassification {
  const remaining = headers["x-ratelimit-remaining"];
  const reset = headers["x-ratelimit-reset"];
  const retryAfter = headers["retry-after"];
  const retrySec = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) : null;

  if (status === 401) {
    return {
      code: "GITHUB_AUTH_REVOKED",
      message: "Your GitHub authorization expired or was revoked. Please reconnect GitHub.",
      isRetriable: true,
      retryAfterSeconds: null,
    };
  }
  if (status === 429 || (status === 403 && (remaining === "0" || retrySec !== null))) {
    const waitFromReset =
      reset && /^\d+$/.test(reset) ? Math.max(1, Number(reset) - Math.floor(Date.now() / 1000)) : null;
    return {
      code: "GITHUB_RATE_LIMITED",
      message: "GitHub API rate limit reached. Please retry after the reset window.",
      isRetriable: true,
      retryAfterSeconds: retrySec ?? waitFromReset ?? 60,
    };
  }
  if (status >= 500) {
    return {
      code: "GITHUB_UNAVAILABLE",
      message: "GitHub is temporarily unavailable. You can retry shortly.",
      isRetriable: true,
      retryAfterSeconds: 30,
    };
  }
  return {
    code: "REPO_NOT_FOUND_OR_INACCESSIBLE",
    message: "Repository not found or you do not have access. For private repositories, enable private access.",
    isRetriable: false,
    retryAfterSeconds: null,
  };
}

export interface RepoPackageSummary {
  readonly path: string;
  readonly hasNext: boolean;
  readonly hasTypeScriptDep: boolean;
  readonly nextVersion: string | null;
}

export interface EligibilityInput {
  readonly sizeKb: number;
  readonly treePaths: readonly string[];
  readonly packages: readonly RepoPackageSummary[];
}

export interface EligibilityOutcome {
  readonly accepted: boolean;
  readonly code: string;
  readonly message: string;
  readonly warning?: string;
  readonly details: Readonly<Record<string, unknown>>;
}

function isCandidateSource(filePath: string): boolean {
  if (EXCLUDED_SEGMENT_REGEX.test(filePath)) return false;
  if (filePath.endsWith(".d.ts") || filePath.endsWith(".min.js")) return false;
  return SOURCE_EXT_REGEX.test(filePath);
}

export function evaluateRepositoryEligibility(
  input: EligibilityInput
): EligibilityOutcome {
  if (input.treePaths.length === 0) {
    return { accepted: false, code: "REPO_EMPTY", message: "Repository has no files to analyze.", details: {} };
  }
  if (input.sizeKb > 153600 || input.treePaths.length > 20000) {
    return {
      accepted: false,
      code: "REPO_TOO_LARGE",
      message: "Repository exceeds Phase 1 limits (max 150 MB archive / 20,000 entries / 3,000 source files).",
      details: { sizeKb: input.sizeKb, entryCount: input.treePaths.length },
    };
  }
  const candidates = input.treePaths.filter(isCandidateSource);
  if (candidates.length === 0) {
    return { accepted: false, code: "NO_SOURCE_FILES", message: "No supported TypeScript or JavaScript source files found.", details: {} };
  }
  if (candidates.length > 3000) {
    return {
      accepted: false,
      code: "REPO_TOO_LARGE",
      message: `Repository contains ${candidates.length} source files (limit is 3,000).`,
      details: { sourceFileCount: candidates.length },
    };
  }
  return evaluateNextAndTypeScript(input, candidates);
}

function evaluateNextAndTypeScript(
  input: EligibilityInput,
  candidates: readonly string[]
): EligibilityOutcome {
  const nextPkgs = input.packages.filter((p) => p.hasNext);
  if (nextPkgs.length === 0) {
    return {
      accepted: false,
      code: "NOT_NEXTJS",
      message: "No Next.js dependency found. GitUni Phase 1 analyzes Next.js + TypeScript repositories only.",
      details: { scannedPackages: input.packages.length },
    };
  }
  const hasTsConfig = input.treePaths.some((p) => /(^|\/)tsconfig(\.[^/]+)?\.json$/i.test(p));
  const hasTsDep = input.packages.some((p) => p.hasTypeScriptDep);
  const tsFiles = candidates.filter((p) => TS_EXT_REGEX.test(p));
  if ((!hasTsConfig && !hasTsDep) || tsFiles.length === 0) {
    return {
      accepted: false,
      code: "NOT_TYPESCRIPT",
      message: "No TypeScript configuration and .ts/.tsx source files were detected.",
      details: { hasTsConfig, hasTsDep, tsFileCount: tsFiles.length },
    };
  }
  const tsRatio = tsFiles.length / candidates.length;
  if (tsRatio < 0.5) {
    return {
      accepted: false,
      code: "TS_NOT_PRIMARY",
      message: `Repository is only ${Math.round(tsRatio * 100)}% TypeScript (minimum 50% required).`,
      details: { tsFileCount: tsFiles.length, sourceFileCount: candidates.length, tsRatio },
    };
  }
  const hasRouter = input.treePaths.some((p) => /(^|\/)(src\/)?(app|pages)\//.test(p));
  return {
    accepted: true,
    code: "ACCEPTED",
    message: "Repository satisfies Next.js and TypeScript requirements.",
    warning: hasRouter ? undefined : "NO_ROUTER_DETECTED",
    details: {
      nextPackages: nextPkgs.map((p) => ({ path: p.path, nextVersion: p.nextVersion })),
      hasTsConfig,
      hasRouter,
      sourceFileCount: candidates.length,
      tsFileCount: tsFiles.length,
      tsRatio: Number(tsRatio.toFixed(3)),
    },
  };
}
