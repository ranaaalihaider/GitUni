import path from "node:path";
import type { GraphFolderRecord } from "@gituni/contracts";
import type { ParsedFileBundle } from "../parse/extract-file.ts";
import type { RawRelationshipEdge } from "./types.ts";

export interface ApiRouteEntry {
  readonly filePath: string;
  readonly pattern: string;
  readonly segments: readonly string[];
}

function appFileToApiPattern(relPath: string): string | null {
  const m = /(?:^|\/)(?:src\/)?app\/(.*)\/route\.[^/]+$/i.exec(relPath);
  if (!m) return null;
  const rawSegs = (m[1] ?? "").split("/").filter((s) => s.length > 0 && !(s.startsWith("(") && s.endsWith(")")));
  return `/${rawSegs.join("/")}`;
}

function pagesFileToApiPattern(relPath: string): string | null {
  const m = /(?:^|\/)(?:src\/)?pages\/(api\/.*)\.[^/]+$/i.exec(relPath);
  if (!m?.[1]) return null;
  const clean = m[1].replace(/\/index$/i, "");
  return `/${clean}`;
}

export function indexApiRoutes(bundles: readonly ParsedFileBundle[]): readonly ApiRouteEntry[] {
  const routes: ApiRouteEntry[] = [];
  for (const b of bundles) {
    if (b.file.isTest || b.file.isConfig) continue;
    const pattern = appFileToApiPattern(b.file.path) ?? pagesFileToApiPattern(b.file.path);
    if (!pattern) continue;
    routes.push({
      filePath: b.file.path,
      pattern,
      segments: pattern.split("/").filter(Boolean),
    });
  }
  return routes.sort((a, b) => a.pattern.localeCompare(b.pattern));
}

function segmentsMatch(reqSegs: readonly string[], routeSegs: readonly string[]): boolean {
  for (let i = 0; i < routeSegs.length; i += 1) {
    const r = routeSegs[i]!;
    if (r.startsWith("[[...")) return true;
    if (r.startsWith("[...")) return i < reqSegs.length;
    const q = reqSegs[i];
    if (q === undefined) return false;
    if (r.startsWith("[") && r.endsWith("]")) continue;
    if (r !== q && q !== "*") return false;
  }
  return reqSegs.length === routeSegs.length;
}

export function matchApiUrlToRoutes(
  rawUrl: string,
  routes: readonly ApiRouteEntry[]
): readonly ApiRouteEntry[] {
  const clean = rawUrl.split("?")[0]?.split("#")[0]?.replace(/^https?:\/\/[^/]+/, "") ?? "";
  if (!clean.startsWith("/api/") && clean !== "/api") return [];
  const reqSegs = clean.split("/").filter(Boolean);
  // Prefer a literal segment over a parameter, then a parameter over a catch-all.
  // Runtime placeholders cannot establish a match to a specific literal.
  let matches = routes.filter((r) => segmentsMatch(reqSegs, r.segments));
  for (let i = 0; i <= reqSegs.length && matches.length > 1; i++) {
    const rank = (r: ApiRouteEntry) => {
      const seg = r.segments[i];
      if (!seg) return 0;
      if (seg.startsWith("[[...")) return 4;
      if (seg.startsWith("[...")) return 3;
      if (seg.startsWith("[")) return 2;
      return reqSegs[i] === "*" ? 5 : 1;
    };
    const best = Math.min(...matches.map(rank));
    matches = matches.filter((r) => rank(r) === best);
  }
  return matches;
}

export function extractRouteWrapsEdges(bundles: readonly ParsedFileBundle[]): readonly RawRelationshipEdge[] {
  const appFiles = bundles.filter((b) => !b.file.isTest && /(?:^|\/)(?:src\/)?app\//.test(b.file.path));
  const layouts = appFiles.filter((b) => b.role === "layout");
  const pagesAndLayouts = appFiles.filter((b) => b.role === "page" || b.role === "layout");
  const edges: RawRelationshipEdge[] = [];

  for (const child of pagesAndLayouts) {
    let dir = child.file.folder;
    const isLayout = child.role === "layout";
    if (isLayout) dir = path.posix.dirname(dir) === "." ? "" : path.posix.dirname(dir);

    while (dir.includes("app")) {
      const parentLayout = layouts.find((l) => l.file.folder === dir && l.file.path !== child.file.path);
      if (parentLayout) {
        edges.push({
          sourceId: parentLayout.file.path,
          targetId: child.file.path,
          type: "route_wraps",
          isTypeOnly: false,
          isDynamic: false,
          viaBarrel: false,
          evidence: { file: parentLayout.file.path, line: 1 },
        });
        break;
      }
      const next = path.posix.dirname(dir);
      if (next === dir || next === ".") break;
      dir = next;
    }
  }
  return edges;
}

export function buildFolderHierarchy(filePaths: readonly string[]): readonly GraphFolderRecord[] {
  const directCount = new Map<string, number>();
  const totalCount = new Map<string, number>();
  const allFolders = new Set<string>([""]);

  for (const fp of filePaths) {
    const dir = path.posix.dirname(fp) === "." ? "" : path.posix.dirname(fp);
    directCount.set(dir, (directCount.get(dir) ?? 0) + 1);
    let cur = dir;
    while (true) {
      allFolders.add(cur);
      totalCount.set(cur, (totalCount.get(cur) ?? 0) + 1);
      if (cur === "") break;
      const parent = path.posix.dirname(cur);
      cur = parent === "." ? "" : parent;
    }
  }

  return [...allFolders].sort().map((folder) => {
    const parent = folder === "" ? null : path.posix.dirname(folder) === "." ? "" : path.posix.dirname(folder);
    const depth = folder === "" ? 0 : folder.split("/").length;
    return {
      path: folder,
      parent_path: parent,
      depth,
      file_count: directCount.get(folder) ?? 0,
      total_file_count: totalCount.get(folder) ?? 0,
    };
  });
}
