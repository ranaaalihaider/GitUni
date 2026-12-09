import type { DiagramEdge, DiagramGroup, DiagramNode, DiagramPanel } from "@gituni/contracts";
import {
  applyDeterministicLayout,
  edgeStrokeWidth,
  filterNodesAndEdges,
  pickNodeFill,
  scaleAndAggregateGraph,
} from "./scale-and-layout";
import { LAYER_PALETTE, VIOLATION_PALETTE, type DiagramSnapshotData, type NormalizedDiagramOptions } from "./types";

export interface BuiltDiagramBody {
  readonly nodes: readonly DiagramNode[];
  readonly edges: readonly DiagramEdge[];
  readonly groups: readonly DiagramGroup[];
  readonly panels: readonly DiagramPanel[];
  readonly unresolved: DiagramSnapshotData["unresolved"];
  readonly notes: ReadonlyArray<{ readonly kind: string; readonly text: string }>;
  readonly layoutEngine: string;
  readonly layoutDirection: "TB" | "LR" | "CIRCULAR";
  readonly totalNodes: number;
  readonly totalEdges: number;
  readonly estimatedReasons: readonly string[];
}

export function buildFolderStructure(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const { nodes: filtFiles, notes } = filterNodesAndEdges(data.nodes.filter((n) => n.kind === "file"), [], opts);
  const riskyFolders = new Set(filtFiles.filter((f) => f.violation_count > 0 || f.in_cycle || f.is_god).map((f) => f.folder));

  const folderNodes: DiagramNode[] = [...data.folders]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((f) => ({
      id: `dir:${f.path || "."}`, kind: "folder", label: `${f.path || "/"} (${f.file_count}/${f.total_file_count})`,
      group: f.parent_path ? `dir:${f.parent_path}` : null, position: { x: 0, y: 0 }, size: 30,
      style: { fill: "#F6F8FA", stroke: riskyFolders.has(f.path) ? VIOLATION_PALETTE.high : "#D0D7DE", shape: "rectangle", dash: false, opacity: 1, badges: riskyFolders.has(f.path) ? ["risk"] : [] },
      attrs: { depth: f.depth, file_count: f.file_count, total_file_count: f.total_file_count },
      source_ids: [f.path], diff_status: null,
    }));

  const edges: DiagramEdge[] = data.folders
    .filter((f) => f.parent_path !== null)
    .map((f) => ({
      id: `contains:${f.parent_path}->${f.path}`, source: `dir:${f.parent_path || "."}`, target: `dir:${f.path}`,
      kind: "contains", weight: 1, count: 1,
      style: { color: "#8C959F", width: 1.5, dash: false, arrow: "none" as const },
      attrs: { is_violation: false, severity: null, reason: null, evidence: [] },
      underlying_edge_ids: [], diff_status: null,
    }));

  const positioned = applyDeterministicLayout(folderNodes, edges, "tree_lr");
  return {
    nodes: positioned, edges, groups: [], panels: [], unresolved: [], notes,
    layoutEngine: "dot", layoutDirection: "LR", totalNodes: data.folders.length, totalEdges: edges.length, estimatedReasons: [],
  };
}

export function buildDependencyDiagram(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const allowed = new Set(["imports_runtime", "reexports", "imports_dynamic", ...(opts.showTypeOnly ? ["imports_type"] : []), ...(opts.showExternal ? ["external_use"] : [])]);
  const { nodes, edges, notes } = filterNodesAndEdges(data.nodes, data.edges.filter((e) => allowed.has(e.type)), opts);
  const scaled = scaleAndAggregateGraph(nodes, edges, opts);
  const positioned = applyDeterministicLayout(scaled.dNodes, scaled.dEdges, "hierarchical");
  return {
    nodes: positioned, edges: scaled.dEdges, groups: scaled.groups, panels: [], unresolved: [],
    notes: [...notes, ...scaled.notes], layoutEngine: "dot", layoutDirection: "TB",
    totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: [],
  };
}

export function buildComponentModule(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const modOpts: NormalizedDiagramOptions = { ...opts, detailLevel: "folder" };
  const { nodes, edges, notes } = filterNodesAndEdges(data.nodes.filter((n) => n.kind === "file"), data.edges, modOpts);
  const forcedGrouped = scaleAndAggregateGraph(nodes, edges, { ...modOpts, detailLevel: "folder" });
  const positioned = applyDeterministicLayout(forcedGrouped.dNodes, forcedGrouped.dEdges, "tree_lr");
  return {
    nodes: positioned, edges: forcedGrouped.dEdges, groups: forcedGrouped.groups, panels: [], unresolved: [],
    notes: [...notes, ...forcedGrouped.notes], layoutEngine: "dot", layoutDirection: "LR",
    totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: [],
  };
}

export function buildComponentComposition(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const compEdges = data.edges.filter((e) => e.type === "renders" || e.type === "uses_hook" || e.type === "route_wraps");
  const touched = new Set<string>();
  for (const e of compEdges) { touched.add(e.source_id); touched.add(e.target_id); }
  const { nodes, edges, notes } = filterNodesAndEdges(data.nodes.filter((n) => touched.has(n.id)), compEdges, { ...opts, detailLevel: "file" });
  const scaled = scaleAndAggregateGraph(nodes, edges, { ...opts, detailLevel: "file" });
  const positioned = applyDeterministicLayout(scaled.dNodes, scaled.dEdges, "tree_tb");
  return {
    nodes: positioned, edges: scaled.dEdges, groups: scaled.groups, panels: [], unresolved: [],
    notes: [...notes, ...scaled.notes], layoutEngine: "dot", layoutDirection: "TB",
    totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: [],
  };
}

export function buildRouteStructure(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const routeRoles = new Set(["page", "layout", "route_handler", "middleware", "server_action"]);
  const routeNodes = data.nodes.filter((n) => n.kind === "file" && !n.is_test && routeRoles.has(n.role));
  const ids = new Set(routeNodes.map((n) => n.id));
  const routeEdges = data.edges.filter((e) => (e.type === "route_wraps" || e.type === "api_call") && ids.has(e.source_id) && ids.has(e.target_id));
  const scaled = scaleAndAggregateGraph(routeNodes, routeEdges, { ...opts, detailLevel: "file" });
  const positioned = applyDeterministicLayout(scaled.dNodes, scaled.dEdges, "tree_lr");
  return {
    nodes: positioned, edges: scaled.dEdges, groups: scaled.groups, panels: [], unresolved: [],
    notes: [], layoutEngine: "dot", layoutDirection: "LR",
    totalNodes: routeNodes.length, totalEdges: routeEdges.length, estimatedReasons: [],
  };
}

export function buildLayeredArchitecture(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const { nodes, edges, notes } = filterNodesAndEdges(data.nodes.filter((n) => n.kind === "file"), data.edges, opts);
  const scaled = scaleAndAggregateGraph(nodes, edges, opts);
  const bands = ["presentation", "state", "api", "logic", "data", "shared", "unknown"];
  const groups: DiagramGroup[] = bands
    .map((b) => ({ id: `band:${b}`, label: b, kind: "layer" as const, member_count: nodes.filter((n) => n.layer === b).length, expanded: true }))
    .filter((g) => g.member_count > 0);
  const positioned = applyDeterministicLayout(scaled.dNodes, scaled.dEdges, "layered_bands").map((n) => ({
    ...n,
    style: { ...n.style, fill: opts.colorMode === "layer" ? (LAYER_PALETTE[String(n.attrs.layer ?? "unknown")] ?? n.style.fill) : n.style.fill },
  }));
  const est = nodes.some((n) => n.layer_confidence < 0.6 && n.layer !== "unknown")
    ? ["Some files have layer confidence < 0.60 (marked with ≈)."]
    : [];
  return {
    nodes: positioned, edges: scaled.dEdges, groups: [...groups, ...scaled.groups], panels: [], unresolved: [],
    notes: [...notes, ...scaled.notes], layoutEngine: "dot", layoutDirection: "TB",
    totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: est,
  };
}

export function buildSimpleEdge(e: DiagramSnapshotData["edges"][number]): DiagramEdge {
  return {
    id: e.id, source: e.source_id, target: e.target_id, kind: e.type, weight: e.weight, count: 1,
    style: { color: e.is_violation && e.severity ? VIOLATION_PALETTE[e.severity] : "#6E7781", width: edgeStrokeWidth(e.weight), dash: e.is_type_only, arrow: "triangle" },
    attrs: { is_violation: e.is_violation, severity: e.severity, reason: e.violation_reason, evidence: e.evidence },
    underlying_edge_ids: [e.id], diff_status: null,
  };
}

export function buildEntityNode(spec: { readonly id: string; readonly label: string; readonly fill: string; readonly shape: DiagramNode["style"]["shape"]; readonly sourceId: string }): DiagramNode {
  return {
    id: spec.id, kind: "entity", label: spec.label, group: null, position: { x: 0, y: 0 }, size: 34,
    style: { fill: spec.fill, stroke: "#D0D7DE", shape: spec.shape, dash: false, opacity: 1, badges: [] },
    attrs: { entity: spec.label }, source_ids: [spec.sourceId], diff_status: null,
  };
}

export { pickNodeFill };
