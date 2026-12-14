import type { GraphFolderRecord } from "@gituni/contracts";
import type { DiscoveryResult } from "../discovery/discover.ts";
import { resolveImportSpecifier } from "../discovery/tsconfig.ts";
import type { ParsedFileBundle, RawImportItem } from "../parse/extract-file.ts";
import { buildSemanticExportIndex, isInferredTypeOnlyImport } from "../analysis/semantic.ts";
import type { ExtractedSchemaResult } from "../schema/extract-schema.ts";
import { buildBarrelIndex, resolveThroughBarrel, type BarrelIndex } from "./barrel-resolver.ts";
import { buildFolderHierarchy, extractRouteWrapsEdges, indexApiRoutes } from "./routes-and-folders.ts";
import { buildSchemaEntityLookup, detectFileSignals, extractAstUsageEdges, type LocalBinding } from "./ast-usage.ts";
import { BAAS_PACKAGES, DIRECT_DB_PACKAGES, type AuxiliaryNodeSpec, type FileGraphMeta, type RawRelationshipEdge, type RawUnresolvedItem } from "./types.ts";

export interface ExtractedRelationships {
  readonly rawEdges: readonly RawRelationshipEdge[];
  readonly rawUnresolved: readonly RawUnresolvedItem[];
  readonly auxNodes: readonly AuxiliaryNodeSpec[];
  readonly fileMetaByPath: ReadonlyMap<string, FileGraphMeta>;
  readonly folders: readonly GraphFolderRecord[];
  readonly depcruiseReport: Readonly<Record<string, unknown>>;
}

interface ImportAcc {
  readonly bindings: Map<string, LocalBinding>;
  readonly importedPackages: Set<string>;
  readonly runtimePackages: Set<string>;
  readonly auxNodes: Map<string, AuxiliaryNodeSpec>;
  readonly edges: RawRelationshipEdge[];
  readonly unresolved: RawUnresolvedItem[];
}

function recordExternalImport(filePath: string, imp: RawImportItem, pkgName: string, acc: ImportAcc): void {
  acc.importedPackages.add(pkgName);
  if (!imp.syntaxTypeOnly) acc.runtimePackages.add(pkgName);
  const pkgId = `pkg:${pkgName}`;
  if (!acc.auxNodes.has(pkgId)) acc.auxNodes.set(pkgId, { id: pkgId, kind: "external_package", label: pkgName });
  acc.edges.push({ sourceId: filePath, targetId: pkgId, type: "external_use", isTypeOnly: imp.syntaxTypeOnly, isDynamic: imp.kind === "dynamic", viaBarrel: false, evidence: { file: filePath, line: imp.line } });
  for (const b of imp.bindings) {
    acc.bindings.set(b, { localName: b, exportedName: b, targetFile: null, packageName: pkgName, isTypeOnly: imp.syntaxTypeOnly, isDbPackage: DIRECT_DB_PACKAGES.has(pkgName), isBaasPackage: BAAS_PACKAGES.has(pkgName) });
  }
}

function recordBarrelImport(
  filePath: string,
  imp: RawImportItem,
  target: { readonly path: string; readonly baseType: RawRelationshipEdge["type"]; readonly isTypeOnly: boolean; readonly barrelIndex: BarrelIndex },
  acc: ImportAcc
): void {
  acc.edges.push({ sourceId: filePath, targetId: target.path, type: target.baseType, isTypeOnly: target.isTypeOnly, isDynamic: imp.kind === "dynamic", viaBarrel: false, evidence: { file: filePath, line: imp.line }, meta: { factual_barrel_hop: true } });
  const resolved = new Set<string>();
  const names = imp.bindings.length > 0 ? imp.bindings : [null];
  for (const sym of names) {
    for (const real of resolveThroughBarrel(target.path, sym, target.barrelIndex)) {
      if (real === filePath) continue;
      resolved.add(real);
      if (sym) acc.bindings.set(sym, { localName: sym, exportedName: sym, targetFile: real, packageName: null, isTypeOnly: target.isTypeOnly, isDbPackage: false, isBaasPackage: false });
    }
  }
  for (const real of resolved) {
    acc.edges.push({ sourceId: filePath, targetId: real, type: target.baseType, isTypeOnly: target.isTypeOnly, isDynamic: imp.kind === "dynamic", viaBarrel: real !== target.path, meta: { imported_from: target.path }, evidence: { file: filePath, line: imp.line } });
  }
}

function processSingleImport(
  bundle: ParsedFileBundle,
  imp: RawImportItem,
  env: { readonly fileSet: ReadonlySet<string>; readonly discovery: DiscoveryResult; readonly barrelIndex: BarrelIndex; readonly isTypeOnlyCheck: (names: readonly string[], target: string) => boolean },
  acc: ImportAcc
): void {
  const res = resolveImportSpecifier({ fromFile: bundle.file.path, specifier: imp.specifier, fileSet: env.fileSet, tsConfigs: env.discovery.tsConfigs, workspaceEntries: env.discovery.workspaceEntries });
  if (res.kind === "external" && res.packageName) { recordExternalImport(bundle.file.path, imp, res.packageName, acc); return; }
  if (res.kind === "builtin" && res.packageName) { acc.importedPackages.add(res.packageName); return; }
  if (res.kind === "unresolved") {
    if (/\.(?:css|scss|sass|less|svg|png|jpg|webp|json)$/i.test(imp.specifier)) return;
    acc.unresolved.push({ sourceId: bundle.file.path, kind: "alias_unresolved", expressionText: imp.specifier.slice(0, 120), reason: `Import specifier '${imp.specifier.slice(0, 80)}' could not be resolved.`, file: bundle.file.path, line: imp.line });
    return;
  }
  if (!res.targetPath || res.targetPath === bundle.file.path) return;
  const isTypeOnly = imp.syntaxTypeOnly || env.isTypeOnlyCheck(imp.bindings, res.targetPath);
  const baseType: RawRelationshipEdge["type"] = imp.kind === "reexport" ? "reexports" : imp.kind === "dynamic" ? "imports_dynamic" : isTypeOnly ? "imports_type" : "imports_runtime";
  if (env.barrelIndex.barrelPaths.has(res.targetPath) && imp.kind !== "reexport") {
    recordBarrelImport(bundle.file.path, imp, { path: res.targetPath, baseType, isTypeOnly, barrelIndex: env.barrelIndex }, acc);
    return;
  }
  acc.edges.push({ sourceId: bundle.file.path, targetId: res.targetPath, type: baseType, isTypeOnly, isDynamic: imp.kind === "dynamic", viaBarrel: false, evidence: { file: bundle.file.path, line: imp.line } });
  for (const b of imp.bindings) acc.bindings.set(b, { localName: b, exportedName: b, targetFile: res.targetPath, packageName: null, isTypeOnly, isDbPackage: false, isBaasPackage: false });
}

function buildDepcruiseReport(edges: readonly RawRelationshipEdge[], unresolved: readonly RawUnresolvedItem[]) {
  const internal = edges.filter((e) => ["imports_runtime", "imports_type", "imports_dynamic", "reexports"].includes(e.type) && !e.viaBarrel);
  const unresImports = unresolved.filter((u) => u.kind === "alias_unresolved");
  const total = internal.length + unresImports.length;
  return {
    checked_edges: internal.length,
    unresolved_imports: unresImports.length,
    agreement_ratio: total > 0 ? Number((internal.length / total).toFixed(4)) : 1,
    mismatches: unresImports.slice(0, 20).map((u) => ({ file: u.file, specifier: u.expressionText, reason: u.reason })),
  };
}

export function extractAllRelationships(bundles: readonly ParsedFileBundle[], discovery: DiscoveryResult, schema: ExtractedSchemaResult): ExtractedRelationships {
  const fileSet = new Set(discovery.files.map((f) => f.path));
  const semantic = buildSemanticExportIndex(bundles);
  const barrelIndex = buildBarrelIndex(bundles, discovery);
  const edges: RawRelationshipEdge[] = [];
  const unresolved: RawUnresolvedItem[] = [];
  const auxNodes = new Map<string, AuxiliaryNodeSpec>();
  const bindingsByFile = new Map<string, Map<string, LocalBinding>>();
  const fileMetaByPath = new Map<string, FileGraphMeta>();

  for (const b of bundles) {
    if (b.parseStatus === "skipped") continue;
    const bindings = new Map<string, LocalBinding>();
    const importedPackages = new Set<string>();
    const runtimePackages = new Set<string>();
    const env = { fileSet, discovery, barrelIndex, isTypeOnlyCheck: (names: readonly string[], target: string) => isInferredTypeOnlyImport(names, target, semantic) };
    for (const imp of b.imports) processSingleImport(b, imp, env, { bindings, importedPackages, runtimePackages, auxNodes, edges, unresolved });
    bindingsByFile.set(b.file.path, bindings);
    fileMetaByPath.set(b.file.path, { path: b.file.path, ...detectFileSignals(b.sourceFile, importedPackages, runtimePackages), executionZone: "unknown" });
  }

  const serverActionFiles = new Set(bundles.filter((b) => b.directive === "use server").map((b) => b.file.path));
  const contextDefiningFiles = new Set([...fileMetaByPath.values()].filter((m) => m.definesContext).map((m) => m.path));
  const dbExportingFiles = new Set([...fileMetaByPath.values()].filter((m) => m.exportsDbClient).map((m) => m.path));
  const browserFactories = new Set([...fileMetaByPath.values()].filter((m) => m.browserFactory && !m.usesDirectDbClient).map((m) => m.path));
  const apiRoutes = indexApiRoutes(bundles);
  const schemaEntityMap = buildSchemaEntityLookup(schema);

  for (const b of bundles) {
    if (b.parseStatus !== "skipped") {
      extractAstUsageEdges({ filePath: b.file.path, sf: b.sourceFile, bindings: bindingsByFile.get(b.file.path) ?? new Map(), serverActionFiles, contextDefiningFiles, dbExportingFiles, browserFactories, apiRoutes, schemaEntityMap, auxNodes, edges, unresolved });
    }
  }
  edges.push(...extractRouteWrapsEdges(bundles));
  return { rawEdges: edges, rawUnresolved: unresolved, auxNodes: [...auxNodes.values()].sort((a, b) => a.id.localeCompare(b.id)), fileMetaByPath, folders: buildFolderHierarchy(bundles.map((b) => b.file.path)), depcruiseReport: buildDepcruiseReport(edges, unresolved) };
}
