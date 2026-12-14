import path from "node:path";
import type {
  CodeSymbolRecord,
  FileMetricRecord,
  FindingRecord,
  GraphCycleRecord,
  GraphEdgeRecord,
  GraphFolderRecord,
  GraphLayer,
  GraphNodeRecord,
  GraphUnresolvedRecord,
  RepoMetricsSummary,
} from "@gituni/contracts";
import type { DiscoveryResult } from "../discovery/discover.ts";
import type { ParsedFileBundle } from "../parse/extract-file.ts";
import type { ExtractedSchemaResult } from "../schema/extract-schema.ts";
import { loadGraphConfigs } from "./config.ts";
import { extractAllRelationships } from "./extract-relationships.ts";
import { createHash } from "node:crypto";
import { computeExecutionZones, mergeAndEnrichEdges, normalizeUnresolved } from "./merge-and-zones.ts";
import { assignFileLayer } from "./layers.ts";
import { evaluateLayerViolations } from "./violations.ts";
import {
  analyzeFactualCycles,
  computeBrandesBetweenness,
  computeLouvainAndFolderModularity,
  computePageRank,
  countWeakComponents,
} from "./analytics.ts";
import { buildRawNodeFeatures, normalizeNodeFeatureTable } from "./features-89.ts";
import { buildArchitecturalFindings, buildRepoVector55 } from "./repo-vector-and-findings.ts";
import { buildGnnExportBundle, computeCanonicalGraphHash, validateGraphIntegrity } from "./validate-and-export.ts";

export interface BuiltDependencyGraph {
  readonly schemaVersion: string;
  readonly configHashPart: string;
  readonly graphHash: string;
  readonly nodes: readonly GraphNodeRecord[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly folders: readonly GraphFolderRecord[];
  readonly unresolved: readonly GraphUnresolvedRecord[];
  readonly cycles: readonly GraphCycleRecord[];
  readonly cyclesWithDynamic: readonly GraphCycleRecord[];
  readonly repoVector: Readonly<Record<string, number>>;
  readonly normalizationStats: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly depcruiseReport: Readonly<Record<string, unknown>>;
  readonly layerSummary: Readonly<Record<string, number>>;
  readonly analysisSummary: Readonly<Record<string, unknown>>;
  readonly findings: readonly FindingRecord[];
  readonly gnnExportGzip: Buffer;
  readonly gnnExportSha256: string;
  readonly graphMs: number;
}

function nearestP90(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.9 * sorted.length) - 1)]!;
}

function computeFileDegrees(filePaths: readonly string[], edges: readonly GraphEdgeRecord[]) {
  const inAll = new Map<string, Set<string>>(filePaths.map((p) => [p, new Set()]));
  const outAll = new Map<string, Set<string>>(filePaths.map((p) => [p, new Set()]));
  const inRun = new Map<string, Set<string>>(filePaths.map((p) => [p, new Set()]));
  const outRun = new Map<string, Set<string>>(filePaths.map((p) => [p, new Set()]));
  const extDeps = new Map<string, Set<string>>(filePaths.map((p) => [p, new Set()]));

  for (const e of edges) {
    if (e.type === "external_use" && extDeps.has(e.source_id)) {
      extDeps.get(e.source_id)!.add(e.target_id);
      continue;
    }
    if (e.type === "route_wraps" || e.meta.factual_barrel_hop) continue;
    if (outAll.has(e.source_id) && inAll.has(e.target_id)) {
      outAll.get(e.source_id)!.add(e.target_id);
      inAll.get(e.target_id)!.add(e.source_id);
      if (!e.is_type_only) {
        outRun.get(e.source_id)!.add(e.target_id);
        inRun.get(e.target_id)!.add(e.source_id);
      }
    }
  }
  return { inAll, outAll, inRun, outRun, extDeps };
}

function identifyHubsAndGods(
  files: readonly Omit<FileMetricRecord, "snapshot_id">[],
  inAll: ReadonlyMap<string, ReadonlySet<string>>,
  outAll: ReadonlyMap<string, ReadonlySet<string>>
): { readonly hubs: ReadonlySet<string>; readonly gods: ReadonlySet<string> } {
  const analyzable = files.filter((f) => !f.is_test && !f.is_config && f.parse_status !== "skipped");
  const hubN = Math.min(10, Math.max(3, Math.round(0.05 * analyzable.length)));
  const ranked = [...analyzable]
    .filter((f) => (inAll.get(f.path)?.size ?? 0) + (outAll.get(f.path)?.size ?? 0) > 0)
    .sort((a, b) => {
      const da = (inAll.get(a.path)?.size ?? 0) + (outAll.get(a.path)?.size ?? 0);
      const db = (inAll.get(b.path)?.size ?? 0) + (outAll.get(b.path)?.size ?? 0);
      return db - da || a.path.localeCompare(b.path);
    });
  const hubs = new Set(ranked.slice(0, hubN).map((f) => f.path));

  const p90In = nearestP90(analyzable.map((f) => inAll.get(f.path)?.size ?? 0));
  const p90Out = nearestP90(analyzable.map((f) => outAll.get(f.path)?.size ?? 0));
  const gods = new Set(
    analyzable
      .filter((f) => {
        if (f.is_barrel) return false;
        const fi = inAll.get(f.path)?.size ?? 0;
        const fo = outAll.get(f.path)?.size ?? 0;
        return fi >= Math.max(5, p90In) && fo >= Math.max(8, p90Out) && f.loc >= 300;
      })
      .map((f) => f.path)
  );
  return { hubs, gods };
}

function buildAllFileNodes(params: {
  readonly sortedFiles: readonly Omit<FileMetricRecord, "snapshot_id">[];
  readonly rawFeatures: ReadonlyArray<Record<string, number | null>>;
  readonly normList: ReadonlyArray<Record<string, number>>;
  readonly layerAssignByPath: ReadonlyMap<string, { readonly layer: GraphLayer; readonly confidence: number; readonly reason: string; readonly conflictNote: string | null }>;
  readonly fileMetaByPath: ReadonlyMap<string, { readonly exportsDbClient: boolean; readonly serverOnlyMarkers: readonly string[] }>;
  readonly violPerFile: ReadonlyMap<string, { readonly count: number; readonly score: number }>;
  readonly cycleIdsByFile: ReadonlyMap<string, readonly number[]>;
  readonly zones: ReadonlyMap<string, "client" | "server" | "shared" | "unknown">;
  readonly communityByNode: ReadonlyMap<string, number>;
  readonly hubs: ReadonlySet<string>;
  readonly gods: ReadonlySet<string>;
  readonly deadSet: ReadonlySet<string>;
}): GraphNodeRecord[] {
  return params.sortedFiles.map((f, idx) => {
    const la = params.layerAssignByPath.get(f.path)!;
    const meta = params.fileMetaByPath.get(f.path);
    const vs = params.violPerFile.get(f.path) ?? { count: 0, score: 0 };
    const cIds = params.cycleIdsByFile.get(f.path) ?? [];
    return {
      id: f.path, kind: "file", path: f.path, label: path.posix.basename(f.path), folder: f.folder,
      loc: f.loc, function_count: f.function_count, export_count: f.export_count, import_count: f.import_count,
      is_test: f.is_test, is_config: f.is_config, is_barrel: f.is_barrel, is_entry_point: f.is_entry_point,
      directive: f.directive, execution_zone: params.zones.get(f.path) ?? "unknown", role: f.role,
      layer: la.layer, layer_confidence: la.confidence, layer_reason: la.reason, layer_conflict_note: la.conflictNote,
      community_id: params.communityByNode.get(f.path) ?? null, features_raw: params.rawFeatures[idx]!, features_norm: params.normList[idx]!,
      violation_count: vs.count, violation_score: vs.score, in_cycle: cIds.length > 0, cycle_ids: cIds,
      is_hub: params.hubs.has(f.path), is_god: params.gods.has(f.path), is_dead: params.deadSet.has(f.path),
      exports_db_client: Boolean(meta?.exportsDbClient), server_only_markers: meta?.serverOnlyMarkers ?? [],
      workspace_package: f.workspace_package,
    };
  });
}

function buildAuxNodes(auxSpecs: ReadonlyArray<{ readonly id: string; readonly kind: "external_package" | "db_model"; readonly label: string }>): GraphNodeRecord[] {
  return auxSpecs.map((a) => ({
    id: a.id, kind: a.kind, path: a.id, label: a.label, folder: "", loc: 0, function_count: 0, export_count: 0, import_count: 0,
    is_test: false, is_config: false, is_barrel: false, is_entry_point: false, directive: "none", execution_zone: "unknown",
    role: a.kind === "db_model" ? "data" : "external", layer: a.kind === "db_model" ? "data" : "unknown",
    layer_confidence: 1, layer_reason: a.kind === "db_model" ? "database entity" : "external package", layer_conflict_note: null,
    community_id: null, features_raw: {}, features_norm: {}, violation_count: 0, violation_score: 0, in_cycle: false,
    cycle_ids: [], is_hub: false, is_god: false, is_dead: false, exports_db_client: false, server_only_markers: [], workspace_package: ".",
  }));
}

function indexCycles(cycles: readonly GraphCycleRecord[]) {
  const cycleIdsByFile = new Map<string, number[]>();
  const cycleSizeByFile = new Map<string, number>();
  for (const c of cycles) {
    for (const id of c.node_ids) {
      const list = cycleIdsByFile.get(id) ?? [];
      list.push(c.cycle_id);
      cycleIdsByFile.set(id, list);
      cycleSizeByFile.set(id, Math.max(cycleSizeByFile.get(id) ?? 0, c.size));
    }
  }
  return { cycleIdsByFile, cycleSizeByFile };
}

function assembleNodesAndFeatures(params: {
  readonly sortedFiles: readonly Omit<FileMetricRecord, "snapshot_id">[];
  readonly symbols: readonly CodeSymbolRecord[];
  readonly m3Findings: readonly FindingRecord[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly cycles: readonly GraphCycleRecord[];
  readonly layerAssignByPath: ReadonlyMap<string, { readonly layer: GraphLayer; readonly confidence: number; readonly reason: string; readonly conflictNote: string | null }>;
  readonly fileMetaByPath: ReadonlyMap<string, { readonly exportsDbClient: boolean; readonly serverOnlyMarkers: readonly string[] }>;
  readonly violPerFile: ReadonlyMap<string, { readonly count: number; readonly score: number; readonly critical: number; readonly high: number; readonly medLow: number }>;
  readonly zones: ReadonlyMap<string, "client" | "server" | "shared" | "unknown">;
}) {
  const filePaths = params.sortedFiles.filter((f) => !f.is_test && !f.is_config && f.parse_status !== "skipped").map((f) => f.path);
  const { cycleIdsByFile, cycleSizeByFile } = indexCycles(params.cycles);
  const deg = computeFileDegrees(filePaths, params.edges);
  const { hubs, gods } = identifyHubsAndGods(params.sortedFiles, deg.inAll, deg.outAll);
  const internal = params.edges.filter((e) => deg.inAll.has(e.source_id) && deg.inAll.has(e.target_id));
  const pr = computePageRank(filePaths, internal);
  const bt = computeBrandesBetweenness(filePaths, internal);
  const mod = computeLouvainAndFolderModularity(filePaths, internal, new Map(params.sortedFiles.map((f) => [f.path, f.folder])));
  const weakComponents = countWeakComponents(filePaths, internal);

  const symbolsByFile = new Map<string, CodeSymbolRecord[]>();
  for (const s of params.symbols) { const l = symbolsByFile.get(s.path) ?? []; l.push(s); symbolsByFile.set(s.path, l); }
  const smellCountByFile = new Map<string, number>();
  for (const f of params.m3Findings) if (f.path) smellCountByFile.set(f.path, (smellCountByFile.get(f.path) ?? 0) + 1);

  const factualIn = new Set(params.edges.filter((e) => e.meta.factual_barrel_hop || !deg.inAll.has(e.source_id)).map((e) => e.target_id));
  const deadSet = new Set(params.sortedFiles.filter((f) => f.parse_status !== "skipped" && !f.is_entry_point && !f.is_test && !f.is_config && (deg.inAll.get(f.path)?.size ?? 0) === 0 && !factualIn.has(f.path)).map((f) => f.path));
  const maxDepth = Math.max(0, ...params.sortedFiles.map((f) => f.depth_from_entry ?? 0));

  const rawFeatures = params.sortedFiles.map((f) => {
    const la = params.layerAssignByPath.get(f.path)!;
    return buildRawNodeFeatures({
      file: f, symbols: symbolsByFile.get(f.path) ?? [], smellCount: smellCountByFile.get(f.path) ?? 0,
      externalDepCount: deg.extDeps.get(f.path)?.size ?? 0, fanInAll: deg.inAll.get(f.path)?.size ?? 0, fanOutAll: deg.outAll.get(f.path)?.size ?? 0,
      fanInRuntime: deg.inRun.get(f.path)?.size ?? 0, fanOutRuntime: deg.outRun.get(f.path)?.size ?? 0,
      inCycle: (cycleIdsByFile.get(f.path)?.length ?? 0) > 0, cycleGroupSize: cycleSizeByFile.get(f.path) ?? 0,
      betweenness: bt.get(f.path) ?? 0, pagerank: pr.get(f.path) ?? 0,
      isHub: hubs.has(f.path), isGod: gods.has(f.path), isDead: deadSet.has(f.path),
      layer: la.layer, layerConfidence: la.confidence, layerConflict: Boolean(la.conflictNote),
      violStats: params.violPerFile.get(f.path) ?? { count: 0, score: 0, critical: 0, high: 0, medLow: 0 },
      zone: params.zones.get(f.path) ?? "unknown",
    });
  });
  const { normList, stats: normalizationStats } = normalizeNodeFeatureTable(rawFeatures, maxDepth);
  const fileNodes = buildAllFileNodes({ sortedFiles: params.sortedFiles, rawFeatures, normList, layerAssignByPath: params.layerAssignByPath, fileMetaByPath: params.fileMetaByPath, violPerFile: params.violPerFile, cycleIdsByFile, zones: params.zones, communityByNode: mod.communityByNode, hubs, gods, deadSet });
  return { fileNodes, normalizationStats, hubs, gods, mod, weakComponents, maxDepth };
}

function summarizeArchitecture(findings: readonly FindingRecord[], policyInvalid: boolean) {
  const review = findings.filter(f => f.estimated).length;
  return { confirmed: findings.length - review, review, policyInvalid };
}

export function buildDependencyGraph(params: {
  readonly bundles: readonly ParsedFileBundle[];
  readonly discovery: DiscoveryResult;
  readonly fileMetrics: readonly Omit<FileMetricRecord, "snapshot_id">[];
  readonly symbols: readonly CodeSymbolRecord[];
  readonly m3Findings: readonly FindingRecord[];
  readonly schema: ExtractedSchemaResult;
  readonly repoMetrics: RepoMetricsSummary;
  readonly extractorVersion: string;
  readonly m3ConfigHash: string;
}): BuiltDependencyGraph {
  const t0 = Date.now();
  const cfg = loadGraphConfigs();
  const policy = params.discovery.architecture.rules;
  const policyHash = createHash("sha256").update(cfg.combinedHash).update(JSON.stringify(policy)).digest("hex");
  const rel = extractAllRelationships(params.bundles, params.discovery, params.schema);
  const zones = computeExecutionZones(params.bundles, rel.fileMetaByPath, rel.rawEdges);
  const mergedEdges = mergeAndEnrichEdges(rel.rawEdges, zones);
  const unresolved = normalizeUnresolved(rel.rawUnresolved);

  const layersByPath = new Map<string, GraphLayer>();
  const layerAssignByPath = new Map(params.fileMetrics.map((f) => { const a = assignFileLayer(f, rel.fileMetaByPath.get(f.path), cfg.layers); layersByPath.set(f.path, a.layer); return [f.path, a] as const; }));
  const viol = evaluateLayerViolations({ files: params.fileMetrics, edges: mergedEdges, layersByPath, fileMetaByPath: rel.fileMetaByPath, cfg: cfg.violations, zones, policy });

  const sortedFiles = [...params.fileMetrics].sort((a, b) => a.path.localeCompare(b.path));
  const barrelPaths = new Set(sortedFiles.filter((f) => f.is_barrel).map((f) => f.path));
  const production = new Set(sortedFiles.filter((f) => !f.is_test && !f.is_config && f.parse_status !== "skipped").map((f) => f.path));
  const productEdges = viol.edges.filter((e) => production.has(e.source_id) && production.has(e.target_id));
  const cycles = analyzeFactualCycles([...production], productEdges, barrelPaths, false);
  const cyclesWithDynamic = analyzeFactualCycles([...production], productEdges, barrelPaths, true);

  const { fileNodes, normalizationStats, hubs, gods, mod, weakComponents, maxDepth } = assembleNodesAndFeatures({
    sortedFiles, symbols: params.symbols, m3Findings: params.m3Findings, edges: viol.edges, cycles,
    layerAssignByPath, fileMetaByPath: rel.fileMetaByPath, violPerFile: viol.perFileStats, zones,
  });
  const allNodes = [...fileNodes, ...buildAuxNodes(rel.auxNodes)].sort((a, b) => a.id.localeCompare(b.id));
  const repoVector = buildRepoVector55({ fileNodes, edges: viol.edges, cycles, unresolvedCount: unresolved.length, weakComponents, longestChain: params.repoMetrics.longestDependencyChain, maxDepth, weightedViolationRatio: viol.weightedViolationRatio, qCommunity: mod.qCommunity, qFolder: mod.qFolder, modularityGap: mod.modularityGap, repoMetrics: params.repoMetrics, tooSmall: params.discovery.tooSmall, workspaceInfo: params.discovery.workspaceInfo });

  validateGraphIntegrity({ nodes: allNodes, edges: viol.edges, repoVector });
  const graphHash = computeCanonicalGraphHash({ nodes: allNodes, edges: viol.edges, unresolved, cycles, repoVector });
  const gnn = buildGnnExportBundle({ nodes: allNodes, edges: viol.edges, repoVector, graphHash, meta: { extractorVersion: params.extractorVersion, configHash: `${params.m3ConfigHash.slice(0, 16)}:${policyHash.slice(0, 16)}`, tooSmall: params.discovery.tooSmall } });
  const layerSummary: Record<string, number> = {};
  for (const n of fileNodes) layerSummary[n.layer] = (layerSummary[n.layer] ?? 0) + 1;

  return {
    schemaVersion: "1.0.0", configHashPart: policyHash, graphHash, nodes: allNodes, edges: viol.edges,
    folders: rel.folders, unresolved, cycles, cyclesWithDynamic, repoVector, normalizationStats,
    depcruiseReport: rel.depcruiseReport, layerSummary,
    analysisSummary: {
      architecture: summarizeArchitecture(viol.findings, params.discovery.architecture.invalid),
      topHubs: [...hubs].slice(0, 10), godModules: [...gods], deadFiles: fileNodes.filter((n) => n.is_dead).map((n) => n.path), cyclesWithDynamicCount: cyclesWithDynamic.length, modularity: { qCommunity: mod.qCommunity, qFolder: mod.qFolder, gap: mod.modularityGap } },
    findings: [...viol.findings, ...buildArchitecturalFindings(fileNodes, cycles, repoVector)],
    gnnExportGzip: gnn.gzip, gnnExportSha256: gnn.sha256, graphMs: Date.now() - t0,
  };
}
