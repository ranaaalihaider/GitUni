import { compositionPairs, matchesPath, type ArchitecturePolicy } from "./architecture-policy.ts";
import path from "node:path";
import type { FileMetricRecord, FindingRecord, FindingSeverity, GraphEdgeRecord, GraphLayer } from "@gituni/contracts";
import type { ViolationsYamlConfig } from "./config.ts";
import type { FileGraphMeta } from "./types.ts";

export interface ViolationEvalResult {
  readonly edges: readonly GraphEdgeRecord[];
  readonly findings: readonly FindingRecord[];
  readonly perFileStats: ReadonlyMap<string, { readonly count: number; readonly score: number; readonly critical: number; readonly high: number; readonly medLow: number }>;
  readonly ratedEdgeCount: number;
  readonly unratedEdgeCount: number;
  readonly weightedViolationRatio: number;
  readonly totalsBySeverity: Readonly<Record<FindingSeverity, number>>;
}

function isFeaturePublicIndex(targetPath: string, isBarrel: boolean): boolean {
  const base = path.posix.basename(targetPath).replace(/\.[^.]+$/, "");
  const m = /(?:^|\/)(?:src\/)?features\/([^/]+)\/([^/]+)$/.exec(targetPath);
  return Boolean(m && (base === "index" || isBarrel));
}

function checkContentViolations(
  edge: GraphEdgeRecord,
  srcFile: Omit<FileMetricRecord, "snapshot_id">,
  srcLayer: GraphLayer,
  meta: { readonly src?: FileGraphMeta; readonly tgt?: FileGraphMeta; readonly cfg: ViolationsYamlConfig }
): { readonly type: string; readonly severity: FindingSeverity; readonly reason: string } | null {
  if (edge.type === "api_call" || edge.type === "server_action_call") return null;
  const isDbTarget = edge.type === "db_access" || Boolean(meta.tgt?.exportsDbClient);
  if ((srcFile.directive === "use client" || meta.src?.executionZone === "client") && isDbTarget && !edge.is_type_only) {
    if (edge.meta.orm === "supabase" || meta.src?.usesBaasClient) {
      return { type: "CLIENT_BAAS_ACCESS", severity: meta.cfg.content_rules.client_baas_sdk_severity, reason: `Client file ${srcFile.path} calls BaaS SDK directly.` };
    }
    return { type: "CLIENT_DB_ACCESS", severity: meta.cfg.content_rules.client_direct_db_severity, reason: `Client file ${srcFile.path} accesses direct database client (${edge.target_id}).` };
  }
  if (srcLayer === "presentation" && edge.type === "db_access") {
    return { type: "PRES_DB_DIRECT", severity: meta.cfg.content_rules.presentation_direct_db_severity, reason: `Presentation file ${srcFile.path} accesses database directly (${edge.target_id}).` };
  }
  return null;
}

function isBrowserFactory(meta: FileGraphMeta | undefined) {
  return meta?.browserFactory && !meta.usesDirectDbClient && !meta.serverOnlyMarkers.length && meta.exportsDbClient;
}

type FileRow = Omit<FileMetricRecord, "snapshot_id">;
interface RuleContext {
  readonly edge: GraphEdgeRecord;
  readonly srcFile: FileRow;
  readonly target?: FileRow;
  readonly srcMeta?: FileGraphMeta;
  readonly tgtMeta?: FileGraphMeta;
  readonly srcLayer: GraphLayer;
  readonly tgtLayer: GraphLayer;
  readonly cfg: ViolationsYamlConfig;
  readonly policy: ArchitecturePolicy;
  readonly composed: boolean;
}
interface Hit {
  readonly type: string;
  readonly severity: FindingSeverity;
  readonly reason: string;
  readonly estimated?: boolean;
}

function checkFeature(p: RuleContext): Hit | null {
  const { edge, policy } = p;
  if (!edge.crosses_feature || isFeaturePublicIndex(edge.target_id, Boolean(p.target?.is_barrel))) return null;
  const via = edge.meta.imported_from;
  if (edge.via_barrel && typeof via === "string" && (isFeaturePublicIndex(via, true) || matchesPath(via, policy.featurePublicPaths))) return null;
  if (matchesPath(edge.source_id, policy.compositionRoots) || matchesPath(edge.target_id, policy.featurePublicPaths)) return null;
  if (p.composed && (edge.type === "renders" || edge.type === "imports_runtime")) return null;
  return { type: "FEATURE_INTERNALS", severity: p.cfg.content_rules.feature_internals_severity,
    estimated: policy.featureBoundaries !== "strict",
    reason: `${edge.source_id} depends on ${edge.target_id} across a feature boundary.` };
}

function serverComponentReadsData(p: RuleContext) {
  if (p.srcMeta?.executionZone !== "server" || p.srcLayer !== "presentation") return false;
  if (p.tgtLayer !== "data" && p.edge.type !== "db_access") return false;
  return p.srcFile.role === "component" || /(?:^|\/)app\//.test(p.srcFile.path);
}

function frameworkBoundary(p: RuleContext) {
  if (p.edge.is_type_only || p.edge.type === "api_call" || p.edge.type === "server_action_call") return true;
  return p.target?.role === "server_action" && p.target.directive === "use server";
}

function evaluateEdgeViolation(p: RuleContext): Hit | null {
  const { edge, srcFile, srcLayer, tgtLayer, policy } = p;
  if (frameworkBoundary(p)) return null;
  if (p.srcMeta?.executionZone === "client" && p.tgtMeta?.serverOnlyMarkers.includes("server-only")) {
    return { type: "CLIENT_SERVER_ONLY", severity: "high", reason: `${edge.source_id} imports server-only module ${edge.target_id}.` };
  }
  if (isBrowserFactory(p.tgtMeta) && p.srcMeta?.executionZone === "client") return null;
  const serverRead = serverComponentReadsData(p);
  if (!serverRead || policy.serverComponentData !== "allow") {
    const hit = checkContentViolations(edge, srcFile, srcLayer, { src: p.srcMeta, tgt: p.tgtMeta, cfg: p.cfg });
    if (hit) return { ...hit, estimated: serverRead ? policy.serverComponentData === "review" : hit.type !== "CLIENT_DB_ACCESS" };
  }
  const feature = checkFeature(p);
  if (feature) return feature;
  if (serverRead && policy.serverComponentData === "allow") return null;
  const cell = p.cfg.matrix[srcLayer]?.[tgtLayer];
  if (!cell) return null;
  return { ...cell, estimated: !serverRead || policy.serverComponentData === "review",
    reason: `${srcLayer} file ${edge.source_id} depends on ${tgtLayer} file ${edge.target_id} (${cell.type}).` };
}

function recordFileViolation(
  stats: Map<string, { count: number; score: number; critical: number; high: number; medLow: number }>,
  filePath: string,
  severity: FindingSeverity,
  weight: number
): void {
  const cur = stats.get(filePath) ?? { count: 0, score: 0, critical: 0, high: 0, medLow: 0 };
  cur.count += 1;
  cur.score += weight;
  if (severity === "critical") cur.critical += 1;
  else if (severity === "high") cur.high += 1;
  else if (severity === "medium" || severity === "low") cur.medLow += 1;
  stats.set(filePath, cur);
}

function detectMixedHandlers(params: {
  readonly files: readonly Omit<FileMetricRecord, "snapshot_id">[];
  readonly layersByPath: ReadonlyMap<string, GraphLayer>;
  readonly fileMetaByPath: ReadonlyMap<string, FileGraphMeta>;
  readonly edges: readonly GraphEdgeRecord[];
  readonly cfg: ViolationsYamlConfig;
  readonly perFile: Map<string, { count: number; score: number; critical: number; high: number; medLow: number }>;
  readonly totals: Record<FindingSeverity, number>;
  readonly findings: FindingRecord[];
}): void {
  const dbSources = new Set(params.edges.filter((e) => e.type === "db_access").map((e) => e.source_id));
  const callsLogic = new Set(params.edges.filter((e) => params.layersByPath.get(e.target_id) === "logic").map((e) => e.source_id));
  const sev = params.cfg.content_rules.mixed_handler_severity;
  const weight = params.cfg.severity_weights[sev] ?? 2;

  for (const f of params.files) {
    if (f.is_test || f.is_config || params.layersByPath.get(f.path) !== "api") continue;
    const meta = params.fileMetaByPath.get(f.path);
    const hasVal = Boolean(meta?.hasValidationLib);
    const hasDb = dbSources.has(f.path) || Boolean(meta?.usesDirectDbClient || meta?.usesBaasClient);
    const hasLogicSignal = f.cc_max >= 10 || !callsLogic.has(f.path);
    if (hasVal && hasDb && hasLogicSignal) {
      recordFileViolation(params.perFile, f.path, sev, weight);
      params.totals[sev] += 1;
      params.findings.push({
        source_module: 4, rule_id: "AR-VIOL-MIXED_HANDLER", category: "layering", severity: sev,
        title: `Mixed-responsibility API handler (${f.path})`,
        message: `${f.path} combines request validation, direct DB access, and inline logic (CC max ${f.cc_max}).`,
        path: f.path, line_start: 1, line_end: f.loc, estimated: true,
        evidence: { files: [f.path], metric: { name: "mixed_handler", value: 1, threshold: 0, source: "GitUni violations.yaml (RL-VIOL-07)" } },
      });
    }
  }
}

interface Evaluation {
  readonly files: readonly FileRow[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly layersByPath: ReadonlyMap<string, GraphLayer>;
  readonly fileMetaByPath: ReadonlyMap<string, FileGraphMeta>;
  readonly zones: ReadonlyMap<string, FileGraphMeta["executionZone"]>;
  readonly cfg: ViolationsYamlConfig;
  readonly policy: ArchitecturePolicy;
}

function collectHits(p: Evaluation) {
  const files = new Map(p.files.map(f => [f.path, f]));
  const composed = compositionPairs(p.edges, p.policy);
  const groups = new Map<string, { hit: Hit; edges: GraphEdgeRecord[] }>();
  let ratedEdgeCount = 0;
  for (const edge of p.edges) {
    const srcFile = files.get(edge.source_id);
    if (!srcFile || srcFile.is_test || srcFile.is_config || edge.meta.factual_barrel_hop || edge.type === "route_wraps" || edge.type === "external_use") continue;
    const srcLayer = p.layersByPath.get(edge.source_id) ?? "unknown";
    const src = p.fileMetaByPath.get(edge.source_id);
    ratedEdgeCount++;
    const hit = evaluateEdgeViolation({
      edge, srcFile, srcLayer, target: files.get(edge.target_id),
      srcMeta: src && { ...src, executionZone: p.zones.get(edge.source_id) ?? "unknown" },
      tgtMeta: p.fileMetaByPath.get(edge.target_id), tgtLayer: p.layersByPath.get(edge.target_id) ?? "unknown",
      policy: p.policy, cfg: p.cfg, composed: composed.has(JSON.stringify([edge.source_id, edge.target_id])),
    });
    if (!hit) continue;
    const key = JSON.stringify([edge.source_id, edge.target_id, hit.type]);
    const group = groups.get(key) ?? { hit, edges: [] };
    group.edges.push(edge);
    groups.set(key, group);
  }
  return { groups, ratedEdgeCount, unratedEdgeCount: p.edges.length - ratedEdgeCount };
}

function makeFinding(hit: Hit, edges: GraphEdgeRecord[], weight: number): FindingRecord {
  const first = edges[0]!;
  const lines = edges.flatMap(e => e.evidence).sort((a,b) => a.line - b.line).slice(0, 10);
  return {
    source_module: 4, rule_id: `AR-VIOL-${hit.type}`, category: "layering", severity: hit.severity,
    title: `${hit.estimated ? "Review" : "Violation"}: ${hit.type}`, message: hit.reason,
    path: first.source_id, line_start: lines[0]?.line ?? 1, line_end: lines[0]?.line ?? 1,
    estimated: Boolean(hit.estimated),
    evidence: { files: [first.source_id, first.target_id], edges: edges.map(e => e.id), lines,
      metric: { name: hit.type, value: weight, threshold: 0, source: "GitUni architecture policy" } },
  };
}

export function evaluateLayerViolations(params: Evaluation): ViolationEvalResult {
  const perFile = new Map<string, { count: number; score: number; critical: number; high: number; medLow: number }>();
  const totals: Record<FindingSeverity, number> = { info: 0, low: 0, medium: 0, high: 0, critical: 0 };
  const findings: FindingRecord[] = [];
  const { groups, ratedEdgeCount, unratedEdgeCount } = collectHits(params);
  const marked = new Map<string, GraphEdgeRecord>();
  for (const { hit, edges } of groups.values()) {
    // Keep the whole dependency graph, but flag the strongest evidence once.
    const edge = edges.find(e => !e.type.startsWith("imports_")) ?? edges[0]!;
    const w = params.cfg.severity_weights[hit.severity] ?? 1;
    totals[hit.severity]++;
    recordFileViolation(perFile, edge.source_id, hit.severity, w);
    findings.push(makeFinding(hit, edges, w));
    marked.set(edge.id, { ...edge, is_violation: true, violation_type: hit.type,
      is_estimated: Boolean(hit.estimated || edge.is_estimated), severity: hit.severity, violation_reason: hit.reason });
  }
  const updatedEdges = params.edges.map(edge => marked.get(edge.id) ?? edge);
  const totalScore = [...perFile.values()].reduce((s, v) => s + v.score, 0);
  detectMixedHandlers({ files: params.files, layersByPath: params.layersByPath, fileMetaByPath: params.fileMetaByPath, edges: updatedEdges, cfg: params.cfg, perFile, totals, findings });
  return { edges: updatedEdges, findings, perFileStats: perFile, ratedEdgeCount, unratedEdgeCount, weightedViolationRatio: Number((totalScore / Math.max(1, ratedEdgeCount)).toFixed(6)), totalsBySeverity: totals };
}
