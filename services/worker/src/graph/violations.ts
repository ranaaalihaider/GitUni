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

const SEV_ORDER: readonly FindingSeverity[] = ["info", "low", "medium", "high", "critical"];

function downgradeSeverity(sev: FindingSeverity): FindingSeverity {
  const idx = SEV_ORDER.indexOf(sev);
  return SEV_ORDER[Math.max(1, idx - 1)] ?? "low";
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
  if (srcFile.directive === "use client" && isDbTarget && !edge.is_type_only) {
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

function evaluateEdgeViolation(params: {
  readonly edge: GraphEdgeRecord;
  readonly srcFile: Omit<FileMetricRecord, "snapshot_id">;
  readonly srcMeta: FileGraphMeta | undefined;
  readonly tgtMeta: FileGraphMeta | undefined;
  readonly tgtIsBarrel: boolean;
  readonly srcLayer: GraphLayer;
  readonly tgtLayer: GraphLayer;
  readonly cfg: ViolationsYamlConfig;
}): { readonly type: string; readonly severity: FindingSeverity; readonly reason: string } | null {
  // Importing a browser SDK factory does not establish a direct database query.
  if (isBrowserFactory(params.tgtMeta) &&
      params.srcFile.directive === "use client" && params.edge.type !== "db_access") return null;
  const contentHit = checkContentViolations(params.edge, params.srcFile, params.srcLayer, { src: params.srcMeta, tgt: params.tgtMeta, cfg: params.cfg });
  if (contentHit) return contentHit;
  if (params.edge.crosses_feature && !isFeaturePublicIndex(params.edge.target_id, params.tgtIsBarrel)) {
    const sev = params.edge.is_type_only ? downgradeSeverity(params.cfg.content_rules.feature_internals_severity) : params.cfg.content_rules.feature_internals_severity;
    return { type: "FEATURE_INTERNALS", severity: sev, reason: `${params.srcFile.path} imports internal file ${params.edge.target_id} across feature boundary.` };
  }
  if (params.srcLayer === "unknown" || params.tgtLayer === "unknown") return null;
  if ((params.edge.type === "api_call" || params.edge.type === "server_action_call") && (params.srcLayer === "presentation" || params.srcLayer === "state") && params.tgtLayer === "api") return null;
  const cell = params.cfg.matrix[params.srcLayer]?.[params.tgtLayer];
  if (!cell) return null;
  return { type: cell.type, severity: params.edge.is_type_only ? downgradeSeverity(cell.severity) : cell.severity, reason: `${params.srcLayer} file ${params.srcFile.path} depends on ${params.tgtLayer} file ${params.edge.target_id} (${cell.type}).` };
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

export function evaluateLayerViolations(params: {
  readonly files: readonly Omit<FileMetricRecord, "snapshot_id">[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly layersByPath: ReadonlyMap<string, GraphLayer>;
  readonly fileMetaByPath: ReadonlyMap<string, FileGraphMeta>;
  readonly cfg: ViolationsYamlConfig;
}): ViolationEvalResult {
  const fileByPath = new Map(params.files.map((f) => [f.path, f]));
  const perFile = new Map<string, { count: number; score: number; critical: number; high: number; medLow: number }>();
  const totals: Record<FindingSeverity, number> = { info: 0, low: 0, medium: 0, high: 0, critical: 0 };
  const findings: FindingRecord[] = [];
  let ratedEdgeCount = 0;
  let unratedEdgeCount = 0;

  const updatedEdges = params.edges.map((edge) => {
    const srcFile = fileByPath.get(edge.source_id);
    if (!srcFile || srcFile.is_test || srcFile.is_config || edge.meta.factual_barrel_hop || edge.type === "route_wraps" || edge.type === "external_use") {
      unratedEdgeCount += 1;
      return edge;
    }
    const srcLayer = params.layersByPath.get(edge.source_id) ?? "unknown";
    const tgtLayer = params.layersByPath.get(edge.target_id) ?? "unknown";
    if (srcLayer === "unknown" && edge.type !== "db_access") { unratedEdgeCount += 1; return edge; }
    ratedEdgeCount += 1;
    const hit = evaluateEdgeViolation({ edge, srcFile, srcMeta: params.fileMetaByPath.get(edge.source_id), tgtMeta: params.fileMetaByPath.get(edge.target_id), tgtIsBarrel: Boolean(fileByPath.get(edge.target_id)?.is_barrel), srcLayer, tgtLayer, cfg: params.cfg });
    if (!hit) return edge;
    const w = params.cfg.severity_weights[hit.severity] ?? 1;
    totals[hit.severity] += 1;
    recordFileViolation(perFile, edge.source_id, hit.severity, w);
    findings.push({ source_module: 4, rule_id: `AR-VIOL-${hit.type}`, category: "layering", severity: hit.severity, title: `Layer violation: ${hit.type}`, message: hit.reason, path: edge.source_id, line_start: edge.evidence[0]?.line ?? 1, line_end: edge.evidence[0]?.line ?? 1, estimated: false, evidence: { files: [edge.source_id, edge.target_id], edges: [edge.id], lines: edge.evidence.slice(0, 5), metric: { name: hit.type, value: w, threshold: 0, source: "GitUni violations.yaml" } } });
    return { ...edge, is_violation: true, violation_type: hit.type, severity: hit.severity, violation_reason: hit.reason };
  });

  detectMixedHandlers({ files: params.files, layersByPath: params.layersByPath, fileMetaByPath: params.fileMetaByPath, edges: updatedEdges, cfg: params.cfg, perFile, totals, findings });
  const totalScore = [...perFile.values()].reduce((s, v) => s + v.score, 0);
  return { edges: updatedEdges, findings, perFileStats: perFile, ratedEdgeCount, unratedEdgeCount, weightedViolationRatio: Number((totalScore / Math.max(1, ratedEdgeCount)).toFixed(6)), totalsBySeverity: totals };
}
