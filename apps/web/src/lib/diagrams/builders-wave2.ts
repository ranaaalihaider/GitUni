import type { DiagramEdge, DiagramGroup, DiagramNode, DiagramPanel } from "@gituni/contracts";
import { applyDeterministicLayout, filterNodesAndEdges, scaleAndAggregateGraph } from "./scale-and-layout";
import { buildEntityNode, buildSimpleEdge, type BuiltDiagramBody } from "./builders-wave1";
import { buildRichClassDiagram } from "./class-builder";
import { VIOLATION_PALETTE, type DiagramSnapshotData, type NormalizedDiagramOptions } from "./types";

export function buildClassDiagram(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  return buildRichClassDiagram(data, opts);
}

export function buildScopedCallDiagram(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const startId = opts.startNodeId!;
  const callEdges = data.edges.filter((e) => e.type === "calls" || e.type === "server_action_call" || e.type === "uses_hook");
  const adj = new Map<string, string[]>();
  for (const e of callEdges) { const l = adj.get(e.source_id) ?? []; l.push(e.target_id); adj.set(e.source_id, l); }
  const depthMap = new Map<string, number>([[startId, 0]]);
  const queue = [startId];
  for (let h = 0; h < queue.length; h += 1) {
    const u = queue[h]!;
    const d = depthMap.get(u)!;
    if (d >= opts.callDepth) continue;
    for (const v of adj.get(u) ?? []) if (!depthMap.has(v)) { depthMap.set(v, d + 1); queue.push(v); }
  }
  const nodes = data.nodes.filter((n) => depthMap.has(n.id));
  const edges = callEdges.filter((e) => depthMap.has(e.source_id) && depthMap.has(e.target_id));
  const scaled = scaleAndAggregateGraph(nodes, edges, { ...opts, detailLevel: "file" });
  const withDepth = scaled.dNodes.map((n) => ({ ...n, attrs: { ...n.attrs, depth: depthMap.get(n.id) ?? 0 } }));
  const positioned = applyDeterministicLayout(withDepth, scaled.dEdges, "tree_lr");
  return {
    nodes: positioned, edges: scaled.dEdges, groups: [], panels: [], unresolved: [],
    notes: [{ kind: "scope", text: `call neighborhood from ${startId} (depth ≤ ${opts.callDepth})` }],
    layoutEngine: "dot", layoutDirection: "LR", totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: [],
  };
}

export function buildErDiagram(data: DiagramSnapshotData): BuiltDiagramBody {
  const fieldsByEntity = new Map<string, string[]>();
  for (const f of data.schemaFields) {
    const list = fieldsByEntity.get(f.entity_id) ?? [];
    list.push(`${f.is_pk ? "PK " : ""}${f.name}: ${f.data_type}${f.is_nullable ? "?" : ""}`);
    fieldsByEntity.set(f.entity_id, list);
  }
  const entityByName = new Map<string, string>();
  const nodes: DiagramNode[] = [...data.schemaEntities]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((e) => {
      const nid = `entity:${e.name}`;
      entityByName.set(e.name.toLowerCase(), nid);
      const base = buildEntityNode({ id: nid, label: `${e.name} (${e.orm})`, fill: "#9A6700", shape: "barrel", sourceId: e.id });
      return { ...base, attrs: { orm: e.orm, kind: e.kind, source_path: e.source_path, fields: fieldsByEntity.get(e.id) ?? [] } };
    });

  const edges: DiagramEdge[] = data.schemaRelations
    .filter((r) => entityByName.has(r.from_entity.toLowerCase()) && entityByName.has(r.to_entity.toLowerCase()))
    .map((r) => ({
      id: `rel:${r.id}`, source: entityByName.get(r.from_entity.toLowerCase())!, target: entityByName.get(r.to_entity.toLowerCase())!,
      kind: r.cardinality, weight: 1, count: 1,
      style: { color: "#0969DA", width: 2, dash: false, arrow: "vee" as const },
      attrs: { is_violation: false, severity: null, reason: null, evidence: [{ file: r.source_path, line: r.line }], label: `${r.cardinality} (${r.from_fields.join(",")})` },
      underlying_edge_ids: [], diff_status: null,
    }));

  const positioned = applyDeterministicLayout(nodes, edges, "tree_lr");
  return {
    nodes: positioned, edges, groups: [], panels: [], unresolved: [], notes: [],
    layoutEngine: "dot", layoutDirection: "LR", totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: [],
  };
}

export function buildCircularDependencyDiagram(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  if (data.cycles.length === 0) {
    return { nodes: [], edges: [], groups: [], panels: [], unresolved: [], notes: [{ kind: "empty", text: "No circular dependencies found." }], layoutEngine: "circo", layoutDirection: "CIRCULAR", totalNodes: 0, totalEdges: 0, estimatedReasons: [] };
  }
  const nodeMap = new Map(data.nodes.map((n) => [n.id, n]));
  const edgeMap = new Map(data.edges.map((e) => [e.id, e]));
  const allNodes = new Map<string, DiagramNode>();
  const allEdges = new Map<string, DiagramEdge>();
  const panels: DiagramPanel[] = [];

  data.cycles.forEach((c, idx) => {
    panels.push({ id: `cycle-${c.cycle_id}`, title: `Cycle #${c.cycle_id} (${c.size} files${c.through_barrel ? ", via barrel" : ""})`, node_ids: c.node_ids, edge_ids: c.edge_ids, cycle_path: c.path, through_barrel: c.through_barrel });
    const members = c.node_ids.map((id) => nodeMap.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x));
    const scaled = scaleAndAggregateGraph(members, [], { ...opts, detailLevel: "file" });
    const ring = applyDeterministicLayout(scaled.dNodes, [], "circular");
    const offsetX = (idx % 3) * 420;
    const offsetY = Math.floor(idx / 3) * 420;
    for (const rn of ring) {
      if (!allNodes.has(rn.id)) allNodes.set(rn.id, { ...rn, position: { x: rn.position.x + offsetX, y: rn.position.y + offsetY } });
    }
    for (const eid of c.edge_ids) {
      const e = edgeMap.get(eid);
      if (e && !allEdges.has(e.id) && allNodes.has(e.source_id) && allNodes.has(e.target_id)) {
        const base = buildSimpleEdge(e);
        allEdges.set(e.id, {
          ...base,
          kind: c.through_barrel ? "cycle (via barrel)" : "cycle",
          style: { color: VIOLATION_PALETTE.high, width: 2.5, dash: c.through_barrel, arrow: "triangle" },
          attrs: { ...base.attrs, is_violation: true, severity: base.attrs.severity ?? "high" },
        });
      }
    }
  });

  const nodes = [...allNodes.values()].sort((a, b) => a.id.localeCompare(b.id));
  const edges = [...allEdges.values()].sort((a, b) => a.id.localeCompare(b.id));
  return {
    nodes, edges, groups: [], panels, unresolved: [], notes: [],
    layoutEngine: "circo", layoutDirection: "CIRCULAR", totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: [],
  };
}

export function buildServerClientBoundary(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const { nodes, edges, notes } = filterNodesAndEdges(data.nodes.filter((n) => n.kind === "file"), data.edges, opts);
  const zoneById = new Map(nodes.map((n) => [n.id, n.execution_zone]));
  const effectiveDetail = nodes.length <= 90 ? "file" : opts.detailLevel;
  const scaled = scaleAndAggregateGraph(nodes, edges, { ...opts, detailLevel: effectiveDetail });
  const groups: DiagramGroup[] = (["server", "shared", "client"] as const)
    .map((z) => ({ id: `zone:${z}`, label: `${z} zone`, kind: "zone" as const, member_count: nodes.filter((n) => n.execution_zone === z).length, expanded: true }))
    .filter((g) => g.member_count > 0);
  const zonedNodes = scaled.dNodes.map((n) => {
    const counts = new Map<string, number>();
    for (const sid of n.source_ids) {
      const z = zoneById.get(sid) ?? "shared";
      counts.set(z, (counts.get(z) ?? 0) + 1);
    }
    const dominant = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "shared";
    return { ...n, group: `zone:${dominant}`, attrs: { ...n.attrs, zone: dominant, execution_zone: dominant } };
  });
  const positioned = applyDeterministicLayout(zonedNodes, scaled.dEdges, "two_zones");
  return {
    nodes: positioned, edges: scaled.dEdges, groups: [...groups, ...scaled.groups], panels: [], unresolved: [],
    notes: [...notes, ...scaled.notes], layoutEngine: "dot", layoutDirection: "LR",
    totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: [],
  };
}

export function buildApiDataFlow(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const flowTypes = new Set(["api_call", "server_action_call", "db_access"]);
  const primaryEdges = data.edges.filter((e) => flowTypes.has(e.type));
  const touched = new Set<string>();
  for (const e of primaryEdges) { touched.add(e.source_id); touched.add(e.target_id); }
  const relevantNodes = data.nodes.filter((n) => touched.has(n.id));
  const { nodes, edges, notes } = filterNodesAndEdges(relevantNodes, primaryEdges, { ...opts, detailLevel: "file" });
  const scaled = scaleAndAggregateGraph(nodes, edges, { ...opts, detailLevel: "file" });
  const positioned = applyDeterministicLayout(scaled.dNodes, scaled.dEdges, "flow_lr");
  const apiUnresolved = data.unresolved.filter((u) => u.kind === "api_call_unmatched" || u.kind === "api_call_ambiguous");
  return {
    nodes: positioned, edges: scaled.dEdges, groups: [], panels: [], unresolved: apiUnresolved,
    notes: apiUnresolved.length > 0 ? [...notes, { kind: "unresolved", text: `${apiUnresolved.length} unresolved API call(s) shown in separate list below` }] : notes,
    layoutEngine: "dot", layoutDirection: "LR", totalNodes: nodes.length, totalEdges: edges.length,
    estimatedReasons: apiUnresolved.length > 0 ? ["Unmatched API URLs listed separately; never promoted to edges."] : [],
  };
}
