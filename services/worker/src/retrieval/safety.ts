import path from "node:path";

const EXCLUDED_DIR_SEGMENTS = new Set([
  "node_modules",
  ".next",
  "dist",
  "build",
  "coverage",
  ".git",
  "out",
  ".turbo",
  ".vercel",
  ".cache",
]);

const SOURCE_EXT = /\.(ts|tsx|js|jsx|mjs)$/i;
const WHITELISTED_CONFIG =
  /(^|\/)(package\.json|tsconfig(\.[^/]+)?\.json|jsconfig\.json|next\.config\.[^/]+|pnpm-workspace\.yaml|[^/]+\.prisma|drizzle\.config\.[^/]+|[^/]+\.entity\.ts)$/i;
const MIGRATION_SQL = /(^|\/)(migrations|drizzle|supabase)\/.*\.sql$/i;
const ENV_FILES = /(^|\/)\.env(\.[a-z0-9_-]+)?$/i;

export const MAX_ARCHIVE_BYTES = 150 * 1024 * 1024;
export const MAX_EXTRACTED_BYTES = 100 * 1024 * 1024;
export const MAX_SINGLE_FILE_BYTES = 1 * 1024 * 1024;

export interface TarEntryDecision {
  readonly extract: boolean;
  readonly relativePath: string | null;
  readonly skipReason?: string;
}

export function evaluateTarEntry(entry: {
  readonly rawName: string;
  readonly type: string;
  readonly size: number;
}): TarEntryDecision {
  if (entry.type !== "file") {
    return { extract: false, relativePath: null, skipReason: `non_file:${entry.type}` };
  }
  const normalized = entry.rawName.replace(/\\/g, "/").replace(/^\/+/, "");
  const segments = normalized.split("/").filter(Boolean);
  if (segments.length <= 1) {
    return { extract: false, relativePath: null, skipReason: "root_only" };
  }
  // GitHub tarballs wrap all files under "<owner>-<repo>-<shortsha>/"
  const innerSegments = segments.slice(1);
  if (innerSegments.some((s) => s === ".." || s === "." || s.includes("\0"))) {
    return { extract: false, relativePath: null, skipReason: "unsafe_path" };
  }
  if (innerSegments.some((s) => EXCLUDED_DIR_SEGMENTS.has(s))) {
    return { extract: false, relativePath: null, skipReason: "excluded_dir" };
  }
  const relPath = innerSegments.join("/");
  if (relPath.endsWith(".d.ts") || relPath.endsWith(".min.js")) {
    return { extract: false, relativePath: null, skipReason: "excluded_artifact" };
  }
  const allowed =
    SOURCE_EXT.test(relPath) ||
    WHITELISTED_CONFIG.test(relPath) ||
    MIGRATION_SQL.test(relPath) ||
    ENV_FILES.test(relPath);
  if (!allowed) {
    return { extract: false, relativePath: null, skipReason: "unsupported_ext" };
  }
  if (entry.size > MAX_SINGLE_FILE_BYTES) {
    return { extract: false, relativePath: relPath, skipReason: "file_too_large" };
  }
  return { extract: true, relativePath: relPath };
}

export function resolveSafeDestPath(baseDir: string, relativePath: string): string | null {
  const resolvedBase = path.resolve(baseDir);
  const candidate = path.resolve(resolvedBase, relativePath);
  const rel = path.relative(resolvedBase, candidate);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return candidate;
}
