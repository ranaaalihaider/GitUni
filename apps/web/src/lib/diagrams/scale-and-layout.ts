import type {
  DiagramColorMode,
  DiagramEdge,
  DiagramGroup,
  DiagramLegendItem,
  DiagramNode,
  FindingSeverity,
  GraphEdgeRecord,
  GraphNodeRecord,
} from "@gituni/contracts";
import { LAYER_PALETTE, NODE_CAP, VIOLATION_PALETTE, type NormalizedDiagramOptions } from "./types";
import { disambiguatedFileLabel, dominantLayerOf, smartSubsystemBucket } from "./arch-patterns";

const SEV_RANK: Readonly<Record<FindingSeverity, number>> = { info: 0, low: 1, medium: 2, high: 3, critical: 4 };

export function severityMax(a: FindingSeverity | null, b: FindingSeverity | null): FindingSeverity | null {
  if (!a) return b;
  if (!b) return a;
  return SEV_RANK[a] >= SEV_RANK[b] ? a : b;
}

export function pickNodeFill(node: GraphNodeRecord, mode: DiagramColorMode): string {
  if (node.kind === "external_package") return "#6E7781";
  if (node.kind === "db_model") return "#9A6700";
  if (mode === "risk") {
    if (node.violation_score >= 10 || node.is_god) return VIOLATION_PALETTE.critical;
    if (node.violation_score > 0 || node.in_cycle) return VIOLATION_PALETTE.high;
    if (node.is_dead) return "#8C959F";
    return "#1A7F37";
  }
  if (mode === "role") {
    if (node.role === "page" || node.role === "layout") return "#0969DA";
    if (node.role === "route_handler" || node.role === "server_action" || node.role === "middleware") return "#0E7490";
    if (node.role === "component" || node.role === "hook") return "#8250DF";
    if (node.role === "service") return "#1A7F37";
    return "#6E7781";
  }
  return LAYER_PALETTE[node.layer] ?? "#AFB8C1";
}

export function nodeBadges(node: GraphNodeRecord): readonly string[] {
  const badges: string[] = [];
  if (node.is_god) badges.push("G");
  if (node.is_hub) badges.push("★");
  if (node.in_cycle) badges.push("cycle");
  if (node.is_dead) badges.push("possibly unused");
  if (node.layer_confidence < 0.6 && node.kind === "file" && !node.is_test && !node.is_config) badges.push("≈");
  return badges;
}

export function edgeStrokeWidth(weight: number): number {
  return Number(Math.min(6, Math.max(1, 1 + Math.log2(Math.max(1, weight)))).toFixed(2));
}

export function filterNodesAndEdges(
  allNodes: readonly GraphNodeRecord[],
  allEdges: readonly GraphEdgeRecord[],
  opts: NormalizedDiagramOptions
): { readonly nodes: readonly GraphNodeRecord[]; readonly edges: readonly GraphEdgeRecord[]; readonly notes: Array<{ readonly kind: string; readonly text: string }> } {
  const notes: Array<{ readonly kind: string; readonly text: string }> = [];
  const nodes = allNodes.filter((n) => {
    if (!opts.showTests && (n.is_test || n.is_config)) return false;
    if (!opts.showExternal && n.kind === "external_package") return false;
    if (opts.folders.length > 0 && n.kind === "file" && !opts.folders.some((f) => n.path.startsWith(f))) return false;
    if (opts.layers.length > 0 && !opts.layers.includes(n.layer)) return false;
    if (opts.features.length > 0 && !opts.features.some((ft) => n.path.includes(`/features/${ft}/`) || n.path.startsWith(`features/${ft}/`))) return false;
    return true;
  });
  const idSet = new Set(nodes.map((n) => n.id));
  const minRank = opts.minSeverity ? SEV_RANK[opts.minSeverity] : 0;

  const edges = allEdges.filter((e) => {
    if (e.meta.factual_barrel_hop) return false;
    if (!idSet.has(e.source_id) || !idSet.has(e.target_id)) return false;
    if (!opts.showTypeOnly && e.is_type_only) return false;
    if (opts.edgeTypes.length > 0 && !opts.edgeTypes.includes(e.type)) return false;
    if (opts.minSeverity && (!e.severity || SEV_RANK[e.severity] < minRank)) return false;
    return true;
  });

  if (!opts.showTests && allNodes.some((n) => n.is_test || n.is_config)) notes.push({ kind: "filter", text: "tests and config files hidden" });
  if (!opts.showTypeOnly && allEdges.some((e) => e.is_type_only)) notes.push({ kind: "filter", text: "type-only edges hidden" });
  if (!opts.showExternal && allNodes.some((n) => n.kind === "external_package")) notes.push({ kind: "filter", text: "external packages hidden" });
  return { nodes, edges, notes };
}

function folderPrefixAtDepth(folder: string, depth: number): string {
  const segs = folder.split("/").filter(Boolean);
  if (segs.length === 0) return ".";
  return segs.slice(0, Math.min(segs.length, depth)).join("/");
}

function chooseGroupingKey(
  nodes: readonly GraphNodeRecord[],
  opts: NormalizedDiagramOptions,
  useSubsystems = false,
  separateLayers = false
): { readonly keyOf: (n: GraphNodeRecord) => string; readonly groupKind: "folder" | "community"; readonly label: string } {
  if (opts.groupBy === "community") {
    return { keyOf: (n) => `comm:${n.community_id ?? 0}`, groupKind: "community", label: "community" };
  }
  if (useSubsystems) {
    return { keyOf: (n) => (n.kind === "file" ? `grp:${smartSubsystemBucket(n)}${separateLayers ? ` · ${n.layer}` : ""}` : n.id), groupKind: "folder", label: "architectural subsystem" };
  }
  for (const depth of [3, 2, 1]) {
    const distinct = new Set(nodes.map((n) => (n.kind === "file" ? folderPrefixAtDepth(n.folder, depth) : n.id)));
    if (distinct.size <= NODE_CAP) {
      return { keyOf: (n) => (n.kind === "file" ? `grp:${folderPrefixAtDepth(n.folder, depth)}` : n.id), groupKind: "folder", label: `folder (depth ${depth})` };
    }
  }
  return { keyOf: (n) => `comm:${n.community_id ?? 0}`, groupKind: "community", label: "community" };
}

function toFileDiagramNode(n: GraphNodeRecord, mode: DiagramColorMode): DiagramNode {
  const deg = Number(n.features_raw.fan_in ?? 0) + Number(n.features_raw.fan_out ?? 0);
  const size = Math.min(48, Math.max(22, 22 + Math.round(Math.log2(deg + 1) * 5)));
  return {
    id: n.id, kind: n.kind === "external_package" ? "external" : n.kind === "db_model" ? "entity" : "file",
    label: disambiguatedFileLabel(n), group: n.folder || null, position: { x: 0, y: 0 }, size,
    style: {
      fill: pickNodeFill(n, mode),
      stroke: n.violation_count > 0 ? VIOLATION_PALETTE.high : n.in_cycle ? "#D4A72C" : "#FFFFFF",
      shape: n.kind === "db_model" ? "barrel" : n.kind === "external_package" ? "diamond" : "round-rectangle",
      dash: n.is_dead, opacity: n.is_dead ? 0.55 : 1, badges: nodeBadges(n),
    },
    attrs: { layer: n.layer, role: n.role, loc: n.loc, zone: n.execution_zone, fan_in: n.features_raw.fan_in ?? 0, fan_out: n.features_raw.fan_out ?? 0, violation_count: n.violation_count },
    source_ids: [n.id], diff_status: null,
  };
}

function linkPriority(e: GraphEdgeRecord) {
  if (e.is_violation) return e.is_estimated ? 1 : 0;
  if (["api_call", "db_access", "server_action_call"].includes(e.type)) return 2;
  return e.type.startsWith("imports_") ? 4 : 3;
}

function aggregateEdgesByGroup(edges: readonly GraphEdgeRecord[], mappedNodeId: ReadonlyMap<string, string>, overview: boolean): DiagramEdge[] {
  const aggMap = new Map<string, { src: string; tgt: string; kind: string; weight: number; count: number; isViol: boolean; estimated: boolean; sev: FindingSeverity | null; reason: string | null; ids: string[]; ev: GraphEdgeRecord["evidence"][number][] }>();
  // One representative link per ordered subsystem pair. Keep all source IDs for inspection.
  const ordered = [...edges].sort((a, b) => linkPriority(a) - linkPriority(b) || a.id.localeCompare(b.id));
  for (const e of ordered) {
    const src = mappedNodeId.get(e.source_id);
    const tgt = mappedNodeId.get(e.target_id);
    if (!src || !tgt || src === tgt) continue;
    const ak = JSON.stringify([src, tgt, overview ? null : e.type]);
    const cur = aggMap.get(ak);
    if (cur) {
      cur.weight += e.weight; cur.count += 1; cur.isViol = cur.isViol || e.is_violation;
      if (cur.estimated === e.is_estimated) cur.sev = severityMax(cur.sev, e.severity);
      if (!cur.reason && e.violation_reason) cur.reason = e.violation_reason;
      cur.ids.push(e.id);
      if (cur.ev.length < 10) cur.ev.push(...e.evidence.slice(0, 2));
    } else {
      aggMap.set(ak, { src, tgt, kind: e.type, weight: e.weight, count: 1, isViol: e.is_violation, estimated: e.is_estimated, sev: e.severity, reason: e.violation_reason, ids: [e.id], ev: [...e.evidence.slice(0, 3)] });
    }
  }
  return [...aggMap.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([ak, a]) => ({
    id: `agg_${ak.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48)}_${a.ids[0]?.slice(0, 6) ?? "0"}`,
    source: a.src, target: a.tgt, kind: a.kind, weight: a.weight, count: a.count,
    style: { color: a.isViol && a.sev ? (a.estimated ? "#B45309" : VIOLATION_PALETTE[a.sev]) : "#6E7781", width: edgeStrokeWidth(a.weight), dash: a.estimated && a.isViol, arrow: "triangle" },
    attrs: { is_violation: a.isViol, is_estimated: a.estimated, severity: a.sev, reason: a.reason, evidence: a.ev.slice(0, 10) },
    underlying_edge_ids: a.ids.sort(), diff_status: null,
  }));
}

function buildGroupedNodes(
  membersByGroup: ReadonlyMap<string, readonly GraphNodeRecord[]>,
  groupKind: "folder" | "community",
  expanded: ReadonlySet<string>,
  mode: DiagramColorMode
) {
  const dNodes: DiagramNode[] = [];
  const groups: DiagramGroup[] = [];
  const mappedNodeId = new Map<string, string>();
  for (const [gk, members] of [...membersByGroup.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const isExpandable = (members.length > 1 && gk.startsWith("grp:")) || gk.startsWith("comm:");
    if (isExpandable && !expanded.has(gk)) {
      const cleanLabel = gk.replace(/^(grp:|comm:)/, "");
      const hasViol = members.some((m) => m.violation_count > 0);
      const hasCycle = members.some((m) => m.in_cycle);
      const domLayer = dominantLayerOf(members);
      const domMember = members.find((m) => m.layer === domLayer) ?? members[0]!;
      groups.push({ id: gk, label: cleanLabel, kind: groupKind, member_count: members.length, expanded: false });
      dNodes.push({
        id: gk, kind: "group", label: `${cleanLabel} (${members.length})`, group: domLayer, position: { x: 0, y: 0 },
        size: Math.min(54, 28 + Math.round(Math.log2(members.length + 1) * 6)),
        style: { fill: pickNodeFill(domMember, mode), stroke: hasViol ? VIOLATION_PALETTE.high : hasCycle ? "#D4A72C" : "#D0D7DE", shape: "rectangle", dash: false, opacity: 1, badges: hasViol ? ["!"] : [] },
        attrs: { member_count: members.length, group_kind: groupKind, layer: domLayer, zone: domMember.execution_zone }, source_ids: members.map((m) => m.id), diff_status: null,
      });
      for (const m of members) mappedNodeId.set(m.id, gk);
    } else {
      if (isExpandable) groups.push({ id: gk, label: gk.replace(/^(grp:|comm:)/, ""), kind: groupKind, member_count: members.length, expanded: true });
      for (const m of members) { mappedNodeId.set(m.id, m.id); dNodes.push(toFileDiagramNode(m, mode)); }
    }
  }
  return { dNodes, groups, mappedNodeId };
}

export function scaleAndAggregateGraph(
  nodes: readonly GraphNodeRecord[],
  edges: readonly GraphEdgeRecord[],
  opts: NormalizedDiagramOptions,
  groupCfg?: { readonly forceGroup?: boolean; readonly useSubsystems?: boolean; readonly separateLayers?: boolean }
) {
  const sortedNodes = [...nodes].sort((a, b) => a.id.localeCompare(b.id));
  const shouldGroup = Boolean(groupCfg?.forceGroup) || sortedNodes.length > NODE_CAP || (opts.detailLevel === "folder" && sortedNodes.length > 56);
  if (!shouldGroup) {
    const dNodes = sortedNodes.map((n) => toFileDiagramNode(n, opts.colorMode));
    const dEdges = edges.map((e) => ({
      id: e.id, source: e.source_id, target: e.target_id, kind: e.type, weight: e.weight, count: 1,
      style: { color: e.is_violation && e.severity ? (e.is_estimated ? "#B45309" : VIOLATION_PALETTE[e.severity]) : e.is_dynamic ? "#0969DA" : "#6E7781", width: edgeStrokeWidth(e.weight), dash: e.is_type_only || e.is_dynamic, arrow: "triangle" as const },
      attrs: { is_violation: e.is_violation, is_estimated: e.is_estimated, severity: e.severity, reason: e.violation_reason, evidence: e.evidence },
      underlying_edge_ids: [e.id], diff_status: null,
    }));
    return { dNodes, dEdges, groups: [] as DiagramGroup[], notes: [] as Array<{ readonly kind: string; readonly text: string }> };
  }
  const { keyOf, groupKind, label } = chooseGroupingKey(sortedNodes, opts, Boolean(groupCfg?.useSubsystems), groupCfg?.separateLayers);
  const membersByGroup = new Map<string, GraphNodeRecord[]>();
  for (const n of sortedNodes) { const k = keyOf(n); const l = membersByGroup.get(k) ?? []; l.push(n); membersByGroup.set(k, l); }
  const { dNodes, groups, mappedNodeId } = buildGroupedNodes(membersByGroup, groupKind, new Set(opts.expandedGroups), opts.colorMode);
  const dEdges = aggregateEdgesByGroup(edges, mappedNodeId, Boolean(groupCfg?.separateLayers));
  return { dNodes, dEdges, groups, notes: [{ kind: "grouping", text: `showing ${dNodes.length} items representing ${sortedNodes.length} files, grouped by ${label}` }] };
}

function computeSemanticRank(n: DiagramNode, strategy: string): number {
  if (strategy === "layered_bands") {
    const order: Record<string, number> = { presentation: 0, state: 1, api: 2, logic: 3, data: 4, shared: 5, unknown: 6 };
    return order[String(n.attrs.layer ?? "unknown")] ?? 5;
  }
  if (strategy === "two_zones") {
    const z = String(n.attrs.zone ?? "unknown");
    return z === "server" ? 0 : z === "shared" ? 1 : z === "client" ? 2 : 3;
  }
  if (strategy === "flow_lr") {
    const l = String(n.attrs.layer ?? "unknown");
    return n.kind === "entity" ? 4 : l === "presentation" || l === "state" ? 0 : l === "api" ? 1 : l === "logic" ? 2 : 3;
  }
  return Number(n.attrs.depth ?? 0);
}

function computeBfsRanks(sorted: readonly DiagramNode[], edges: readonly DiagramEdge[]): Map<string, number> {
  const inDeg = new Map<string, number>(sorted.map((n) => [n.id, 0]));
  const adj = new Map<string, string[]>(sorted.map((n) => [n.id, []]));
  for (const e of edges) {
    if (adj.has(e.source) && inDeg.has(e.target)) { adj.get(e.source)!.push(e.target); inDeg.set(e.target, (inDeg.get(e.target) ?? 0) + 1); }
  }
  const rank = new Map<string, number>();
  const q = sorted.filter((n) => (inDeg.get(n.id) ?? 0) === 0).map((n) => n.id);
  for (const id of q) rank.set(id, 0);
  for (let h = 0; h < q.length; h += 1) {
    const u = q[h]!;
    for (const v of adj.get(u) ?? []) if (!rank.has(v)) { rank.set(v, (rank.get(u) ?? 0) + 1); q.push(v); }
  }
  return rank;
}

export function applyDeterministicLayout(
  nodes: readonly DiagramNode[],
  edges: readonly DiagramEdge[],
  strategy: "tree_lr" | "tree_tb" | "layered_bands" | "two_zones" | "flow_lr" | "circular" | "hierarchical"
): DiagramNode[] {
  const sorted = [...nodes].sort((a, b) => a.id.localeCompare(b.id));
  if (strategy === "circular") {
    const r = Math.max(120, sorted.length * 36);
    return sorted.map((n, i) => ({ ...n, position: { x: Math.round(r * Math.cos((2 * Math.PI * i) / Math.max(1, sorted.length))), y: Math.round(r * Math.sin((2 * Math.PI * i) / Math.max(1, sorted.length))) } }));
  }
  const useSemantic = strategy === "layered_bands" || strategy === "two_zones" || strategy === "flow_lr";
  const bfs = useSemantic ? new Map<string, number>() : computeBfsRanks(sorted, edges);
  const buckets = new Map<number, DiagramNode[]>();
  for (const n of sorted) {
    const r = useSemantic ? computeSemanticRank(n, strategy) : (bfs.get(n.id) ?? computeSemanticRank(n, strategy));
    const list = buckets.get(r) ?? [];
    list.push(n);
    buckets.set(r, list);
  }
  const horizontal = strategy === "tree_lr" || strategy === "two_zones" || strategy === "flow_lr";
  const positioned: DiagramNode[] = [];
  let y = 0;
  for (const [rank, group] of [...buckets.entries()].sort((a, b) => a[0] - b[0])) {
    group.forEach((n, idx) => positioned.push({ ...n, position: { x: horizontal ? rank * 250 : (idx % 8) * 200, y: horizontal ? idx * 88 : y + Math.floor(idx / 8) * 96 } }));
    y += 160 + Math.floor((group.length - 1) / 8) * 96;
  }
  return positioned.sort((a, b) => a.id.localeCompare(b.id));
}

export function buildStandardLegend(mode: DiagramColorMode, hasViolations: boolean, hasCycles: boolean): readonly DiagramLegendItem[] {
  const items: DiagramLegendItem[] =
    mode === "risk"
      ? [
          { kind: "color", label: "Clean", value: "#1A7F37" },
          { kind: "color", label: "Violation / Cycle", value: VIOLATION_PALETTE.high },
          { kind: "color", label: "Critical / God", value: VIOLATION_PALETTE.critical },
        ]
      : Object.entries(LAYER_PALETTE).map(([l, hex]) => ({ kind: "color" as const, label: l, value: hex }));
  if (hasViolations) items.push({ kind: "line", label: "Layer violation", value: VIOLATION_PALETTE.high }, { kind: "line", label: "Needs review", value: "#B45309" });
  if (hasCycles) items.push({ kind: "badge", label: "In cycle", value: "#D4A72C" });
  items.push({ kind: "badge", label: "Hub (★) · God (G)", value: "#1F2328" });
  return items;
}
