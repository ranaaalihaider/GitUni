import type { DiagramEdge, DiagramGroup, DiagramNode, DiagramPanel, GraphNodeRecord } from "@gituni/contracts";
import { collectArchitecturalSignals, detectNodePatternTags } from "./arch-patterns";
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

function folderArchTag(pathStr: string): string {
  if (/(?:^|\/)mvc(?:\/|$)/i.test(pathStr)) return " [MVC]";
  if (/(?:^|\/)(?:features|modules)(?:\/|$)/i.test(pathStr)) return " [Feature]";
  if (/(?:^|\/)api(?:\/|$)/i.test(pathStr)) return " [API]";
  if (/(?:^|\/)(?:prisma|drizzle|db|repositories)(?:\/|$)/i.test(pathStr)) return " [Data]";
  if (/(?:^|\/)components(?:\/|$)/i.test(pathStr)) return " [UI]";
  return "";
}

export function buildFolderStructure(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const { nodes: filtFiles, notes } = filterNodesAndEdges(data.nodes.filter((n) => n.kind === "file"), [], opts);
  const activeFolderSet = new Set<string>([""]);
  for (const f of filtFiles) {
    let cur = f.folder;
    while (true) {
      activeFolderSet.add(cur);
      if (!cur) break;
      const idx = cur.lastIndexOf("/");
      cur = idx === -1 ? "" : cur.slice(0, idx);
    }
  }
  const visibleFolders = opts.showTests ? data.folders : data.folders.filter((f) => activeFolderSet.has(f.path));
  const keptIds = new Set(visibleFolders.map((f) => `dir:${f.path || "."}`));
  const riskyFolders = new Set(filtFiles.filter((f) => f.violation_count > 0 || f.in_cycle || f.is_god).map((f) => f.folder));

  const folderNodes: DiagramNode[] = [...visibleFolders]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((f) => ({
      id: `dir:${f.path || "."}`, kind: "folder", label: `${f.path || "/"}${folderArchTag(f.path)} (${f.file_count}/${f.total_file_count})`,
      group: f.parent_path !== null ? `dir:${f.parent_path || "."}` : null, position: { x: 0, y: 0 }, size: 30,
      style: { fill: "#F6F8FA", stroke: riskyFolders.has(f.path) ? VIOLATION_PALETTE.high : "#D0D7DE", shape: "rectangle", dash: false, opacity: 1, badges: riskyFolders.has(f.path) ? ["risk"] : [] },
      attrs: { depth: f.depth, file_count: f.file_count, total_file_count: f.total_file_count },
      source_ids: [f.path], diff_status: null,
    }));

  const edges: DiagramEdge[] = visibleFolders
    .filter((f) => f.parent_path !== null && keptIds.has(`dir:${f.parent_path || "."}`))
    .map((f) => ({
      id: `contains:${f.parent_path}->${f.path}`, source: `dir:${f.parent_path || "."}`, target: `dir:${f.path}`,
      kind: "contains", weight: 1, count: 1, style: { color: "#8C959F", width: 1.5, dash: false, arrow: "none" as const },
      attrs: { is_violation: false, severity: null, reason: null, evidence: [] }, underlying_edge_ids: [], diff_status: null,
    }));

  return {
    nodes: applyDeterministicLayout(folderNodes, edges, "tree_lr"), edges, groups: [], panels: [], unresolved: [], notes,
    layoutEngine: "dot", layoutDirection: "LR", totalNodes: visibleFolders.length, totalEdges: edges.length, estimatedReasons: [],
  };
}

export function buildDependencyDiagram(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const allowed = new Set(["imports_runtime", "calls", "reexports", "imports_dynamic", ...(opts.showTypeOnly ? ["imports_type"] : []), ...(opts.showExternal ? ["external_use"] : [])]);
  const { nodes, edges, notes } = filterNodesAndEdges(data.nodes.filter((n) => n.kind !== "db_model"), data.edges.filter((e) => allowed.has(e.type)), opts);
  const scaled = scaleAndAggregateGraph(nodes, edges, opts);
  return {
    nodes: applyDeterministicLayout(scaled.dNodes, scaled.dEdges, "hierarchical"), edges: scaled.dEdges, groups: scaled.groups, panels: [], unresolved: [],
    notes: [...notes, ...scaled.notes], layoutEngine: "dot", layoutDirection: "TB", totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: [],
  };
}

export function buildComponentModule(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const modOpts: NormalizedDiagramOptions = { ...opts, detailLevel: "folder" };
  const { nodes, edges, notes } = filterNodesAndEdges(data.nodes.filter((n) => n.kind === "file"), data.edges, modOpts);
  const forcedGrouped = scaleAndAggregateGraph(nodes, edges, modOpts, { forceGroup: true, useSubsystems: true });
  const enriched = forcedGrouped.dNodes.map((n) => ({
    ...n,
    label: `${n.label.replace(/^grp:/, "")}${folderArchTag(n.id)}`,
  }));
  return {
    nodes: applyDeterministicLayout(enriched, forcedGrouped.dEdges, "tree_lr"), edges: forcedGrouped.dEdges, groups: forcedGrouped.groups, panels: [], unresolved: [],
    notes: [...notes, ...forcedGrouped.notes], layoutEngine: "dot", layoutDirection: "LR", totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: [],
  };
}

export function buildComponentComposition(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const compTypes = new Set(["renders", "uses_hook", "route_wraps", "context_use", "server_action_call"]);
  const compEdges = data.edges.filter((e) => compTypes.has(e.type));
  const touched = new Set<string>();
  for (const e of compEdges) { touched.add(e.source_id); touched.add(e.target_id); }
  const { nodes, edges, notes } = filterNodesAndEdges(data.nodes.filter((n) => touched.has(n.id)), compEdges, { ...opts, detailLevel: "file" });
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const scaled = scaleAndAggregateGraph(nodes, edges, { ...opts, detailLevel: "file" });
  const enriched = scaled.dNodes.map((dn) => {
    const raw = nodeMap.get(dn.id);
    const zoneTag = raw?.execution_zone === "client" ? " [Client]" : raw?.role === "page" || raw?.role === "layout" ? " [RSC]" : "";
    const group = raw?.role === "layout" || raw?.role === "page" ? "Layouts & RSC Pages" : raw?.execution_zone === "client" ? "Client Components" : "Hooks, Context & Actions";
    return { ...dn, label: `${dn.label}${zoneTag}`, group };
  });
  return {
    nodes: applyDeterministicLayout(enriched, scaled.dEdges, "tree_tb"), edges: scaled.dEdges, groups: scaled.groups, panels: [], unresolved: [],
    notes: [...notes, ...scaled.notes], layoutEngine: "dot", layoutDirection: "TB", totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: [],
  };
}

const NEXT_SPECIAL_ROUTE_RE = /(?:^|\/)(?:page|layout|route|loading|error|global-error|not-found|template|default|middleware|proxy)\.[jt]sx?$/;

function traceTransitivePageToApiEdges(routeIds: ReadonlySet<string>, allNodes: readonly GraphNodeRecord[], allEdges: DiagramSnapshotData["edges"]): DiagramEdge[] {
  const renderAdj = new Map<string, string[]>();
  const apiTargets = new Map<string, Array<{ readonly target: string; readonly kind: string }>>();
  for (const e of allEdges) {
    if (e.type === "renders") { const l = renderAdj.get(e.source_id) ?? []; l.push(e.target_id); renderAdj.set(e.source_id, l); }
    if ((e.type === "api_call" || e.type === "server_action_call") && routeIds.has(e.target_id)) {
      const l = apiTargets.get(e.source_id) ?? []; l.push({ target: e.target_id, kind: e.type }); apiTargets.set(e.source_id, l);
    }
  }
  const out: DiagramEdge[] = [];
  const seen = new Set<string>();
  for (const page of allNodes.filter((n) => routeIds.has(n.id) && (n.role === "page" || n.role === "layout"))) {
    const visited = new Set<string>([page.id]);
    const q = [...(renderAdj.get(page.id) ?? [])];
    while (q.length > 0) {
      const cur = q.shift()!;
      if (visited.has(cur)) continue;
      visited.add(cur);
      for (const hit of apiTargets.get(cur) ?? []) {
        const key = `${page.id}->${hit.target}`;
        if (!seen.has(key) && page.id !== hit.target) {
          seen.add(key);
          out.push({ id: `page-api:${key}`, source: page.id, target: hit.target, kind: `${hit.kind} (via UI)`, weight: 1, count: 1, style: { color: "#0E7490", width: 1.8, dash: true, arrow: "triangle" }, attrs: { is_violation: false, severity: null, reason: null, evidence: [] }, underlying_edge_ids: [], diff_status: null });
        }
      }
      for (const nxt of renderAdj.get(cur) ?? []) if (!visited.has(nxt)) q.push(nxt);
    }
  }
  return out;
}

function connectUiRoutesToAncestorLayouts(routeNodes: readonly GraphNodeRecord[], dNodes: readonly DiagramNode[], existingEdges: readonly DiagramEdge[]): DiagramEdge[] {
  const existingTargets = new Set(existingEdges.filter((e) => e.kind === "route_wraps").map((e) => e.target));
  const layoutByFolder = new Map<string, string>();
  const uiWrappedSet = new Set(routeNodes.filter((n) => n.role !== "route_handler" && n.role !== "middleware" && !/(?:^|\/)(?:route|middleware|proxy)\.[jt]sx?$/.test(n.path)).map((n) => n.id));
  for (const n of routeNodes) if (n.role === "layout" || /(?:^|\/)layout\.[jt]sx?$/.test(n.path)) layoutByFolder.set(n.folder, n.id);
  const extra: DiagramEdge[] = [];
  for (const n of dNodes) {
    if (existingTargets.has(n.id) || !uiWrappedSet.has(n.id)) continue;
    const parts = n.id.split("/");
    parts.pop();
    while (parts.length > 0) {
      const parentLayout = layoutByFolder.get(parts.join("/"));
      if (parentLayout && parentLayout !== n.id && dNodes.some((x) => x.id === parentLayout)) {
        extra.push({ id: `route-tree:${parentLayout}->${n.id}`, source: parentLayout, target: n.id, kind: "route_wraps", weight: 1, count: 1, style: { color: "#0969DA", width: 1.5, dash: false, arrow: "triangle" }, attrs: { is_violation: false, severity: null, reason: null, evidence: [] }, underlying_edge_ids: [], diff_status: null });
        break;
      }
      parts.pop();
    }
  }
  return extra;
}

export function buildRouteStructure(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const routeRoles = new Set(["page", "layout", "route_handler", "middleware", "server_action"]);
  const routeNodes = data.nodes.filter((n) => n.kind === "file" && !n.is_test && (routeRoles.has(n.role) || NEXT_SPECIAL_ROUTE_RE.test(n.path)));
  const ids = new Set(routeNodes.map((n) => n.id));
  const sig = collectArchitecturalSignals(data.nodes, data.edges, data.symbols);
  const routeEdges = data.edges.filter((e) => (e.type === "route_wraps" || e.type === "api_call" || e.type === "server_action_call") && ids.has(e.source_id) && ids.has(e.target_id));
  const scaled = scaleAndAggregateGraph(routeNodes, routeEdges, { ...opts, detailLevel: "file" });
  const enrichedNodes = scaled.dNodes.map((dn) => {
    const verbs = sig.routeVerbsByPath.get(dn.id);
    const isApi = dn.id.includes("/api/") || verbs !== undefined;
    return { ...dn, label: verbs && verbs.length > 0 ? `${dn.label} [${verbs.join(",")}]` : dn.label, group: isApi ? "API Route Handlers" : "UI Pages & Layouts" };
  });
  const layoutEdges = connectUiRoutesToAncestorLayouts(routeNodes, enrichedNodes, scaled.dEdges);
  const transitiveApiEdges = traceTransitivePageToApiEdges(ids, data.nodes, data.edges);
  const allEdges = [...scaled.dEdges, ...layoutEdges, ...transitiveApiEdges];
  return {
    nodes: applyDeterministicLayout(enrichedNodes, allEdges, "tree_lr"), edges: allEdges, groups: scaled.groups, panels: [], unresolved: [],
    notes: [], layoutEngine: "dot", layoutDirection: "LR", totalNodes: routeNodes.length, totalEdges: allEdges.length, estimatedReasons: [],
  };
}

export function buildLayeredArchitecture(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const candidateNodes = data.nodes.filter((n) => n.kind === "file" || n.kind === "db_model");
  const { nodes, edges, notes } = filterNodesAndEdges(candidateNodes, data.edges, opts);
  const sig = collectArchitecturalSignals(data.nodes, data.edges, data.symbols);
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const scaled = scaleAndAggregateGraph(nodes, edges, opts, { useSubsystems: true, separateLayers: true });
  const bands = ["presentation", "state", "api", "logic", "data", "shared", "unknown"];
  const groups: DiagramGroup[] = bands
    .map((b) => ({ id: `band:${b}`, label: b, kind: "layer" as const, member_count: nodes.filter((n) => n.layer === b).length, expanded: true }))
    .filter((g) => g.member_count > 0);
  const positioned = applyDeterministicLayout(scaled.dNodes, scaled.dEdges, "layered_bands").map((n) => {
    const raw = nodeMap.get(n.id);
    const tags = raw ? detectNodePatternTags(raw, sig) : [];
    const tagSuffix = tags.length > 0 ? ` [${tags.join("·")}]` : "";
    const layer = String(n.attrs.layer ?? raw?.layer ?? "unknown");
    return {
      ...n,
      label: `${n.label}${tagSuffix}`,
      attrs: { ...n.attrs, layer, arch_tags: tags },
      style: { ...n.style, fill: opts.colorMode === "layer" ? (LAYER_PALETTE[layer] ?? n.style.fill) : n.style.fill },
    };
  });
  const est = nodes.some((n) => n.kind === "file" && n.layer_confidence < 0.6 && n.layer !== "unknown")
    ? ["Some files have layer confidence < 0.60 (marked with ≈)."]
    : [];
  return {
    nodes: positioned, edges: scaled.dEdges, groups: [...groups, ...scaled.groups], panels: [], unresolved: [],
    notes: [...notes, ...scaled.notes], layoutEngine: "dot", layoutDirection: "TB", totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: est,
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

export function buildEntityNode(spec: { readonly id: string; readonly label: string; readonly fill: string; readonly shape: DiagramNode["style"]["shape"]; readonly sourceId: string; readonly sourceIds?: readonly string[] }): DiagramNode {
  return {
    id: spec.id, kind: "entity", label: spec.label, group: null, position: { x: 0, y: 0 }, size: 34,
    style: { fill: spec.fill, stroke: "#D0D7DE", shape: spec.shape, dash: false, opacity: 1, badges: [] },
    attrs: { entity: spec.label }, source_ids: spec.sourceIds ?? [spec.sourceId], diff_status: null,
  };
}

export { pickNodeFill };
