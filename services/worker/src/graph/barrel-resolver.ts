import ts from "typescript";
import type { DiscoveryResult } from "../discovery/discover.ts";
import { resolveImportSpecifier } from "../discovery/tsconfig.ts";
import type { ParsedFileBundle } from "../parse/extract-file.ts";

interface ReexportLink {
  readonly targetPath: string;
  readonly exportedName: string | "*";
  readonly originalName: string | "*";
}

export interface BarrelIndex {
  readonly reexportsByFile: ReadonlyMap<string, readonly ReexportLink[]>;
  readonly barrelPaths: ReadonlySet<string>;
}

function collectFileReexports(
  bundle: ParsedFileBundle,
  fileSet: ReadonlySet<string>,
  discovery: DiscoveryResult
): readonly ReexportLink[] {
  const links: ReexportLink[] = [];
  for (const stmt of bundle.sourceFile.statements) {
    if (!ts.isExportDeclaration(stmt) || !stmt.moduleSpecifier || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
    const res = resolveImportSpecifier({
      fromFile: bundle.file.path,
      specifier: stmt.moduleSpecifier.text,
      fileSet,
      tsConfigs: discovery.tsConfigs,
      workspaceEntries: discovery.workspaceEntries,
    });
    if (res.kind !== "internal" || !res.targetPath) continue;
    if (!stmt.exportClause) {
      links.push({ targetPath: res.targetPath, exportedName: "*", originalName: "*" });
    } else if (ts.isNamedExports(stmt.exportClause)) {
      for (const el of stmt.exportClause.elements) {
        const exported = el.name.text;
        const original = el.propertyName ? el.propertyName.text : exported;
        links.push({ targetPath: res.targetPath, exportedName: exported, originalName: original });
      }
    }
  }
  return links;
}

export function buildBarrelIndex(
  bundles: readonly ParsedFileBundle[],
  discovery: DiscoveryResult
): BarrelIndex {
  const fileSet = new Set(discovery.files.map((f) => f.path));
  const reexportsByFile = new Map<string, readonly ReexportLink[]>();
  const barrelPaths = new Set<string>();
  for (const b of bundles) {
    if (b.isBarrel) barrelPaths.add(b.file.path);
    const links = collectFileReexports(b, fileSet, discovery);
    if (links.length > 0) reexportsByFile.set(b.file.path, links);
  }
  return { reexportsByFile, barrelPaths };
}

/**
 * Resolves a symbol imported from a barrel file through any re-export chain to the
 * real defining file(s), preventing infinite recursion on barrel cycles.
 */
export function resolveThroughBarrel(
  barrelPath: string,
  symbolName: string | null,
  index: BarrelIndex
): readonly string[] {
  if (!index.barrelPaths.has(barrelPath)) return [barrelPath];
  const visited = new Set<string>([barrelPath]);
  const targets = new Set<string>();

  function step(current: string, name: string | null): void {
    const links = index.reexportsByFile.get(current) ?? [];
    if (links.length === 0) {
      targets.add(current);
      return;
    }
    const matched = name
      ? links.filter((l) => l.exportedName === name || l.exportedName === "*")
      : links;
    if (matched.length === 0) {
      targets.add(current);
      return;
    }
    for (const l of matched) {
      if (visited.has(l.targetPath)) continue;
      visited.add(l.targetPath);
      if (index.barrelPaths.has(l.targetPath)) {
        step(l.targetPath, l.originalName === "*" ? name : l.originalName);
      } else {
        targets.add(l.targetPath);
      }
    }
  }

  step(barrelPath, symbolName);
  return [...targets].sort();
}
