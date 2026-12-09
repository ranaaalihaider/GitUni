import type { CodeSymbolRecord, FileMetricRecord, GraphExecutionZone, GraphLayer } from "@gituni/contracts";

export const LAYER_ORDER: readonly GraphLayer[] = ["presentation", "state", "logic", "data", "api", "shared", "unknown"];
export const ROLE_ORDER = [
  "page", "layout", "route_handler", "server_action", "middleware", "component",
  "hook", "service", "util", "type_definition", "config", "test",
] as const;
export const ZONE_ORDER: readonly GraphExecutionZone[] = ["client", "server", "shared", "unknown"];

const PERCENTILE_FEATURES = new Set([
  "loc", "sloc", "function_count", "export_count", "import_count", "class_count", "component_count", "type_decl_count",
  "cc_avg", "cc_max", "cc_sum", "cognitive_avg", "cognitive_max", "max_nesting_depth", "longest_function_loc",
  "max_params", "max_statements", "max_nested_callbacks", "functions_over_cc_15", "functions_over_loc_50",
  "halstead_volume", "halstead_difficulty", "halstead_effort", "smell_count",
  "fan_in", "fan_out", "cbo", "external_dep_count", "fan_in_runtime", "fan_out_runtime", "lcom4_max",
  "cycle_group_size", "betweenness", "pagerank", "depth_from_entry", "folder_depth",
  "violation_count", "violation_score", "critical_count", "high_count", "medium_low_count",
  "any_count", "ts_ignore_count", "ts_expect_error_count", "non_null_assertion_count",
  "hooks_used_count", "props_count_max",
]);

export const NODE_FEATURE_NAMES: readonly string[] = [
  "loc", "sloc", "function_count", "export_count", "import_count", "class_count", "component_count", "type_decl_count",
  "cc_avg", "cc_max", "cc_sum", "cognitive_avg", "cognitive_max", "max_nesting_depth", "longest_function_loc",
  "max_params", "max_statements", "max_nested_callbacks", "functions_over_cc_15", "functions_over_loc_50",
  "maintainability_index", "halstead_volume", "halstead_difficulty", "halstead_effort", "comment_ratio",
  "duplication_ratio", "mi_band", "smell_count",
  "fan_in", "fan_out", "instability", "cbo", "external_dep_count", "fan_in_runtime", "fan_out_runtime", "lcom4_max",
  "in_cycle", "cycle_group_size", "betweenness", "pagerank", "depth_from_entry", "folder_depth",
  "reachable_from_entry", "is_hub", "is_god_module", "is_dead_candidate",
  ...LAYER_ORDER.map((l) => `layer_${l}`),
  "layer_confidence", "layer_conflict",
  "violation_count", "violation_score", "critical_count", "high_count", "medium_low_count",
  "any_count", "ts_ignore_count", "ts_expect_error_count", "non_null_assertion_count",
  "is_client", "is_server_directive", "hooks_used_count", "props_count_max", "is_barrel",
  "has_matching_test", "is_test", "is_config", "is_entry_point",
  ...ROLE_ORDER.map((r) => `role_${r}`),
  ...ZONE_ORDER.map((z) => `zone_${z}`),
];

export interface RawNodeFeatureInput {
  readonly file: Omit<FileMetricRecord, "snapshot_id">;
  readonly symbols: readonly CodeSymbolRecord[];
  readonly smellCount: number;
  readonly externalDepCount: number;
  readonly fanInAll: number;
  readonly fanOutAll: number;
  readonly fanInRuntime: number;
  readonly fanOutRuntime: number;
  readonly inCycle: boolean;
  readonly cycleGroupSize: number;
  readonly betweenness: number;
  readonly pagerank: number;
  readonly isHub: boolean;
  readonly isGod: boolean;
  readonly isDead: boolean;
  readonly layer: GraphLayer;
  readonly layerConfidence: number;
  readonly layerConflict: boolean;
  readonly violStats: { readonly count: number; readonly score: number; readonly critical: number; readonly high: number; readonly medLow: number };
  readonly zone: GraphExecutionZone;
}

function buildFlagAndHotFeatures(inp: RawNodeFeatureInput): Record<string, number> {
  const f = inp.file;
  const out: Record<string, number> = {
    in_cycle: Number(inp.inCycle), cycle_group_size: inp.cycleGroupSize, betweenness: inp.betweenness, pagerank: inp.pagerank,
    folder_depth: f.folder === "" ? 0 : f.folder.split("/").length, reachable_from_entry: Number(f.depth_from_entry !== null),
    is_hub: Number(inp.isHub), is_god_module: Number(inp.isGod), is_dead_candidate: Number(inp.isDead),
    layer_confidence: inp.layerConfidence, layer_conflict: Number(inp.layerConflict),
    violation_count: inp.violStats.count, violation_score: inp.violStats.score, critical_count: inp.violStats.critical,
    high_count: inp.violStats.high, medium_low_count: inp.violStats.medLow,
    any_count: f.any_count, ts_ignore_count: f.ts_ignore_count, ts_expect_error_count: f.ts_expect_error_count, non_null_assertion_count: f.non_null_count,
    is_client: Number(f.directive === "use client"), is_server_directive: Number(f.directive === "use server"),
    hooks_used_count: f.hooks_used.length, props_count_max: f.props_count_max, is_barrel: Number(f.is_barrel),
    has_matching_test: Number(f.has_matching_test), is_test: Number(f.is_test), is_config: Number(f.is_config), is_entry_point: Number(f.is_entry_point),
  };
  for (const l of LAYER_ORDER) out[`layer_${l}`] = Number(inp.layer === l);
  for (const r of ROLE_ORDER) out[`role_${r}`] = Number(f.role === r);
  for (const z of ZONE_ORDER) out[`zone_${z}`] = Number(inp.zone === z);
  return out;
}

export function buildRawNodeFeatures(inp: RawNodeFeatureInput): Record<string, number | null> {
  const f = inp.file;
  const typeDecls = inp.symbols.filter((s) => s.kind === "interface" || s.kind === "type" || s.kind === "enum").length;
  const fnSyms = inp.symbols.filter((s) => ["function", "method", "component", "hook"].includes(s.kind));
  const inst = inp.fanInAll + inp.fanOutAll > 0 ? Number((inp.fanOutAll / (inp.fanInAll + inp.fanOutAll)).toFixed(6)) : 0;
  return {
    loc: f.loc, sloc: f.sloc, function_count: f.function_count, export_count: f.export_count, import_count: f.import_count,
    class_count: f.class_count, component_count: f.component_count, type_decl_count: typeDecls,
    cc_avg: f.cc_avg, cc_max: f.cc_max, cc_sum: f.cc_sum, cognitive_avg: f.cognitive_avg, cognitive_max: f.cognitive_max,
    max_nesting_depth: f.max_nesting, longest_function_loc: f.longest_function_loc, max_params: f.max_params,
    max_statements: f.max_statements, max_nested_callbacks: f.max_nested_callbacks,
    functions_over_cc_15: fnSyms.filter((s) => s.cc > 15).length, functions_over_loc_50: fnSyms.filter((s) => s.loc > 50).length,
    maintainability_index: Number((f.maintainability_index / 100).toFixed(6)),
    halstead_volume: f.halstead_volume, halstead_difficulty: f.halstead_difficulty, halstead_effort: f.halstead_effort,
    comment_ratio: f.comment_ratio, duplication_ratio: f.duplication_ratio,
    mi_band: f.maintainability_index >= 20 ? 1 : f.maintainability_index >= 10 ? 0.5 : 0, smell_count: inp.smellCount,
    fan_in: inp.fanInAll, fan_out: inp.fanOutAll, instability: inst, cbo: Math.max(f.cbo, inp.fanInAll + inp.fanOutAll),
    external_dep_count: inp.externalDepCount, fan_in_runtime: inp.fanInRuntime, fan_out_runtime: inp.fanOutRuntime,
    lcom4_max: f.lcom4_max, depth_from_entry: f.depth_from_entry,
    ...buildFlagAndHotFeatures(inp),
  };
}

function percentileRanks(values: readonly number[]): readonly number[] {
  const n = values.length;
  if (n === 0) return [];
  if (n === 1) return [0.5];
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const out = new Array<number>(n).fill(0);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && indexed[j + 1]!.v === indexed[i]!.v) j += 1;
    const avgRank = (i + j) / 2;
    const pct = Number((avgRank / (n - 1)).toFixed(6));
    for (let k = i; k <= j; k += 1) out[indexed[k]!.i] = pct;
    i = j + 1;
  }
  return out;
}

export function normalizeNodeFeatureTable(
  rawList: ReadonlyArray<Record<string, number | null>>,
  maxDepthInRepo: number
): { readonly normList: readonly Record<string, number>[]; readonly stats: Record<string, Record<string, number>> } {
  const n = rawList.length;
  const normList: Record<string, number>[] = Array.from({ length: n }, () => ({}));
  const stats: Record<string, Record<string, number>> = {};

  for (const name of NODE_FEATURE_NAMES) {
    const vals = rawList.map((row) => {
      const v = row[name];
      if (v === null || v === undefined) return name === "depth_from_entry" ? maxDepthInRepo + 1 : 0;
      return v;
    });
    const mean = n > 0 ? vals.reduce((a, b) => a + b, 0) / n : 0;
    const variance = n > 0 ? vals.reduce((a, b) => a + (b - mean) ** 2, 0) / n : 0;
    const std = Math.sqrt(variance);
    stats[name] = {
      n,
      min: n > 0 ? Number(Math.min(...vals).toFixed(6)) : 0,
      max: n > 0 ? Number(Math.max(...vals).toFixed(6)) : 0,
      mean: Number(mean.toFixed(6)),
      std: Number(std.toFixed(6)),
    };
    const normalized = PERCENTILE_FEATURES.has(name) ? percentileRanks(vals) : vals.map((v) => Number(v.toFixed(6)));
    for (let i = 0; i < n; i += 1) {
      const rawNull = rawList[i]![name] === null && name === "lcom4_max";
      normList[i]![name] = rawNull ? 0 : normalized[i]!;
    }
  }
  return { normList, stats };
}
