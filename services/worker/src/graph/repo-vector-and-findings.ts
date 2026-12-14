import type {
  FindingRecord,
  FindingSeverity,
  GraphCycleRecord,
  GraphEdgeRecord,
  GraphNodeRecord,
  RepoMetricsSummary,
} from "@gituni/contracts";

export const REPO_VECTOR_NAMES: readonly string[] = [
  "file_count", "total_loc", "avg_loc", "median_loc", "p90_loc", "test_file_ratio",
  "node_count", "dependency_edge_count", "density", "weak_component_count", "mean_degree", "longest_dependency_chain", "max_depth_from_entry",
  "cycle_count", "largest_cycle_size", "files_in_cycles_ratio", "barrel_cycle_count",
  "max_fan_in", "max_fan_out", "god_module_count", "hub_count", "max_pagerank", "max_betweenness", "avg_instability",
  "dead_file_count", "dead_file_ratio",
  "cross_folder_edge_ratio", "cross_feature_edge_ratio", "weighted_violation_ratio", "unknown_layer_ratio",
  "client_file_ratio", "files_over_300_loc_ratio", "type_only_edge_ratio", "barrel_file_ratio",
  "violation_total", "violation_critical", "violation_high", "violation_medium", "violation_low",
  "modularity_q_community", "modularity_q_folder", "modularity_gap",
  "avg_cc", "avg_mi", "duplication_ratio_repo",
  "any_per_kloc", "ts_strict", "avg_cognitive", "comment_ratio_repo", "tech_debt_ratio_est",
  "unresolved_ratio", "too_small", "is_monorepo", "app_router_present", "pages_router_present",
];

function nearestPercentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx]!;
}

function maxOf(nodes: readonly GraphNodeRecord[], key: string): number {
  return nodes.length > 0 ? Math.max(...nodes.map((f) => Number(f.features_raw[key] ?? 0))) : 0;
}

function buildQualityAndContextVec(params: {
  readonly totalLoc: number;
  readonly eCount: number;
  readonly unresolvedCount: number;
  readonly violTotals: Readonly<Record<FindingSeverity, number>>;
  readonly qCommunity: number;
  readonly qFolder: number;
  readonly modularityGap: number;
  readonly repoMetrics: RepoMetricsSummary;
  readonly tooSmall: boolean;
  readonly workspaceInfo: { readonly isMonorepo: boolean; readonly appRouterPresent: boolean; readonly pagesRouterPresent: boolean };
}): Record<string, number> {
  const r = (x: number) => Number(x.toFixed(6));
  const v = params.violTotals;
  const denom = params.eCount + params.unresolvedCount;
  return {
    violation_total: v.critical + v.high + v.medium + v.low + v.info, violation_critical: v.critical, violation_high: v.high, violation_medium: v.medium, violation_low: v.low,
    modularity_q_community: r(params.qCommunity), modularity_q_folder: r(params.qFolder), modularity_gap: r(params.modularityGap),
    avg_cc: r(params.repoMetrics.avgCc), avg_mi: r(params.repoMetrics.avgMi), duplication_ratio_repo: r(params.repoMetrics.duplicationRatio),
    any_per_kloc: r(params.totalLoc > 0 ? (params.repoMetrics.anyCount / params.totalLoc) * 1000 : 0),
    ts_strict: Number(params.repoMetrics.tsStrict), avg_cognitive: r(params.repoMetrics.avgCognitive),
    comment_ratio_repo: r(params.repoMetrics.commentRatio), tech_debt_ratio_est: r(params.repoMetrics.techDebtRatioEst),
    unresolved_ratio: r(denom > 0 ? params.unresolvedCount / denom : 0), too_small: Number(params.tooSmall),
    is_monorepo: Number(params.workspaceInfo.isMonorepo), app_router_present: Number(params.workspaceInfo.appRouterPresent), pages_router_present: Number(params.workspaceInfo.pagesRouterPresent),
  };
}

export function buildRepoVector55(params: {
  readonly fileNodes: readonly GraphNodeRecord[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly cycles: readonly GraphCycleRecord[];
  readonly unresolvedCount: number;
  readonly weakComponents: number;
  readonly longestChain: number;
  readonly maxDepth: number;
  readonly weightedViolationRatio: number;
  readonly qCommunity: number;
  readonly qFolder: number;
  readonly modularityGap: number;
  readonly repoMetrics: RepoMetricsSummary;
  readonly tooSmall: boolean;
  readonly workspaceInfo: { readonly isMonorepo: boolean; readonly appRouterPresent: boolean; readonly pagesRouterPresent: boolean };
}): Record<string, number> {
  const analyzable = params.fileNodes.filter((n) => !n.is_test && !n.is_config);
  const n = analyzable.length;
  const locs = analyzable.map((f) => f.loc).sort((a, b) => a - b);
  const totalLoc = locs.reduce((a, b) => a + b, 0);
  const ids = new Set(analyzable.map((f) => f.id));
  const depEdges = params.edges.filter((e) => ids.has(e.source_id) && !e.meta.factual_barrel_hop && e.type !== "route_wraps" && e.type !== "external_use");
  const eCount = depEdges.length;
  // Density and degree describe a simple directed graph of production files.
  const pairs = new Set(depEdges.filter((e) => !e.is_type_only && ids.has(e.target_id) && e.source_id !== e.target_id)
    .map((e) => JSON.stringify([e.source_id, e.target_id])));
  const edgeTotals = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const e of depEdges) if (e.is_violation && e.severity) edgeTotals[e.severity]++;
  const ratio = (num: number, den: number) => Number((den > 0 ? num / den : 0).toFixed(6));
  return {
    file_count: params.fileNodes.length, total_loc: totalLoc, avg_loc: ratio(totalLoc, n), median_loc: nearestPercentile(locs, 50), p90_loc: nearestPercentile(locs, 90),
    test_file_ratio: ratio(params.fileNodes.filter((f) => f.is_test).length, params.fileNodes.length),
    node_count: n, dependency_edge_count: eCount, density: ratio(pairs.size, n > 1 ? n * (n - 1) : 0),
    weak_component_count: params.weakComponents, mean_degree: ratio(2 * pairs.size, n), longest_dependency_chain: params.longestChain, max_depth_from_entry: params.maxDepth,
    cycle_count: params.cycles.length, largest_cycle_size: params.cycles.length > 0 ? Math.max(...params.cycles.map((c) => c.size)) : 0,
    files_in_cycles_ratio: ratio(analyzable.filter((f) => f.in_cycle).length, n), barrel_cycle_count: params.cycles.filter((c) => c.through_barrel).length,
    max_fan_in: maxOf(analyzable, "fan_in"), max_fan_out: maxOf(analyzable, "fan_out"),
    god_module_count: analyzable.filter((f) => f.is_god).length, hub_count: analyzable.filter((f) => f.is_hub).length,
    max_pagerank: Number(maxOf(analyzable, "pagerank").toFixed(6)), max_betweenness: Number(maxOf(analyzable, "betweenness").toFixed(6)),
    avg_instability: ratio(analyzable.reduce((s, f) => s + Number(f.features_raw.instability ?? 0), 0), n),
    dead_file_count: analyzable.filter((f) => f.is_dead).length, dead_file_ratio: ratio(analyzable.filter((f) => f.is_dead).length, n),
    cross_folder_edge_ratio: ratio(depEdges.filter((e) => e.crosses_folder).length, eCount), cross_feature_edge_ratio: ratio(depEdges.filter((e) => e.crosses_feature).length, eCount),
    weighted_violation_ratio: Number(params.weightedViolationRatio.toFixed(6)), unknown_layer_ratio: ratio(analyzable.filter((f) => f.layer === "unknown").length, n),
    client_file_ratio: ratio(analyzable.filter((f) => f.directive === "use client").length, n), files_over_300_loc_ratio: ratio(analyzable.filter((f) => f.loc > 300).length, n),
    type_only_edge_ratio: ratio(depEdges.filter((e) => e.is_type_only).length, eCount), barrel_file_ratio: ratio(analyzable.filter((f) => f.is_barrel).length, n),
    ...buildQualityAndContextVec({ totalLoc, eCount, unresolvedCount: params.unresolvedCount, violTotals: edgeTotals, qCommunity: params.qCommunity, qFolder: params.qFolder, modularityGap: params.modularityGap, repoMetrics: params.repoMetrics, tooSmall: params.tooSmall, workspaceInfo: params.workspaceInfo }),
  };
}

function addNodeFindings(fileNodes: readonly GraphNodeRecord[], out: FindingRecord[]): void {
  for (const n of fileNodes) {
    if (n.is_god) {
      out.push({ source_module: 4, rule_id: "AR-GOD-MODULE", category: "architecture", severity: "high", title: `God module detected (${n.label})`, message: `${n.path} has high fan-in, high fan-out, and ${n.loc} LOC.`, path: n.path, line_start: 1, line_end: n.loc, estimated: false, evidence: { files: [n.path] } });
    }
    if (n.is_hub) {
      out.push({ source_module: 4, rule_id: "AR-HUB", category: "architecture", severity: "info", title: `High-centrality hub (${n.label})`, message: `${n.path} is among the most coupled modules in the graph.`, path: n.path, line_start: 1, line_end: 1, estimated: false, evidence: { files: [n.path] } });
    }
    if (n.is_dead) {
      out.push({ source_module: 4, rule_id: "AR-DEAD-FILE", category: "dead_code", severity: "low", title: `Potential dead file (${n.label})`, message: "No static inbound dependency (may be used via non-literal imports, framework conventions, or external tooling).", path: n.path, line_start: 1, line_end: 1, estimated: true, evidence: { files: [n.path] } });
    }
    if (n.layer === "presentation" && Number(n.features_raw.cc_max ?? 0) > 15) {
      out.push({ source_module: 4, rule_id: "AR-LOGIC-IN-UI", category: "architecture", severity: "low", title: `Complex logic inside UI file (${n.label})`, message: `Presentation file ${n.path} has max cyclomatic complexity ${n.features_raw.cc_max}.`, path: n.path, line_start: 1, line_end: n.loc, estimated: true, evidence: { files: [n.path] } });
    }
  }
}

function addRepoThresholdFindings(rv: Readonly<Record<string, number>>, out: FindingRecord[]): void {
  const unk = rv.unknown_layer_ratio ?? 0;
  if (unk >= 0.25) {
    const sev: FindingSeverity = unk >= 0.75 ? "high" : unk >= 0.5 ? "medium" : "low";
    out.push({ source_module: 4, rule_id: "AR-UNKNOWN-LAYERS", category: "layering", severity: sev, title: `High unknown-layer ratio (${Math.round(unk * 100)}%)`, message: "High ratio of unclassified files indicates unclear architectural boundaries.", path: null, line_start: null, line_end: null, estimated: false, evidence: { metric: { name: "unknown_layer_ratio", value: unk, threshold: 0.25, source: "GitUni RL-LAYER-09" } } });
  }
  const rules: ReadonlyArray<{ readonly hit: boolean; readonly rule_id: string; readonly category: string; readonly severity: FindingSeverity; readonly title: string; readonly message: string }> = [
    { hit: (rv.modularity_q_folder ?? 0) < 0.2 && (rv.modularity_gap ?? 0) > 0.2, rule_id: "AR-LOW-MODULARITY", category: "architecture", severity: "medium", title: "Folder layout misaligned with dependency communities", message: `Folder modularity (${rv.modularity_q_folder}) trails community modularity (${rv.modularity_q_community}).` },
    { hit: (rv.cross_feature_edge_ratio ?? 0) > 0.3, rule_id: "AR-CROSS-FEATURE-HEAVY", category: "architecture", severity: "medium", title: "High cross-feature coupling", message: `${Math.round((rv.cross_feature_edge_ratio ?? 0) * 100)}% of edges cross feature boundaries.` },
    { hit: (rv.longest_dependency_chain ?? 0) > 12, rule_id: "AR-DEEP-CHAIN", category: "dependency", severity: "low", title: `Deep dependency chain (${rv.longest_dependency_chain} hops)`, message: "Long dependency chains increase ripple-effect risk." },
    { hit: (rv.files_over_300_loc_ratio ?? 0) > 0.2, rule_id: "AR-LARGE-FILE-RATIO", category: "size", severity: "medium", title: "Many oversized source files", message: `${Math.round((rv.files_over_300_loc_ratio ?? 0) * 100)}% of analyzable files exceed 300 LOC.` },
    { hit: (rv.too_small ?? 0) === 1, rule_id: "AR-TOO-SMALL", category: "architecture", severity: "info", title: "Repository has fewer than 15 analyzable files", message: "Too small for reliable architectural classification." },
    { hit: (rv.unresolved_ratio ?? 0) > 0.25, rule_id: "AR-UNRESOLVED-HIGH", category: "dependency", severity: "info", title: "High unresolved relationship ratio", message: `${Math.round((rv.unresolved_ratio ?? 0) * 100)}% of candidates could not be statically resolved.` },
  ];
  for (const r of rules) {
    if (r.hit) out.push({ source_module: 4, rule_id: r.rule_id, category: r.category, severity: r.severity, title: r.title, message: r.message, path: null, line_start: null, line_end: null, estimated: false, evidence: {} });
  }
}

export function buildArchitecturalFindings(fileNodes: readonly GraphNodeRecord[], cycles: readonly GraphCycleRecord[], rv: Readonly<Record<string, number>>): readonly FindingRecord[] {
  const out: FindingRecord[] = cycles.map((c) => ({
    source_module: 4, rule_id: c.through_barrel ? "AR-BARREL-CYCLE" : "AR-CYCLE",
    category: "dependency", severity: c.size >= 5 ? "high" : "medium",
    title: c.through_barrel ? `Barrel circular dependency (${c.size} files)` : `Runtime dependency cycle (${c.size} files)`,
    message: `Cycle path: ${c.path.join(" -> ")}.`,
    path: c.node_ids[0] ?? null, line_start: 1, line_end: 1, estimated: false,
    evidence: { files: c.node_ids, edges: c.edge_ids, cycle_id: c.cycle_id },
  }));
  addNodeFindings(fileNodes, out);
  addRepoThresholdFindings(rv, out);
  return out;
}
