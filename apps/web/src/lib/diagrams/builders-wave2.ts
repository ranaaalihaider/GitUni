import type { DiagramEdge, DiagramGroup, DiagramNode, DiagramPanel, GraphEdgeRecord, GraphNodeRecord } from "@gituni/contracts";
import { collectArchitecturalSignals, detectNodePatternTags } from "./arch-patterns";
import { applyDeterministicLayout, filterNodesAndEdges, scaleAndAggregateGraph } from "./scale-and-layout";
import { buildEntityNode, buildSimpleEdge, type BuiltDiagramBody } from "./builders-wave1";
import { buildRichClassDiagram } from "./class-builder";
import { VIOLATION_PALETTE, type DiagramSnapshotData, type NormalizedDiagramOptions, type SchemaEntityRow } from "./types";

export function buildClassDiagram(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  return buildRichClassDiagram(data, opts);
}

export function buildScopedCallDiagram(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const startId = opts.startNodeId!;
  const callTypes = new Set(["calls", "server_action_call", "uses_hook", "api_call", "renders", "db_access"]);
  const callEdges = data.edges.filter((e) => callTypes.has(e.type));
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
  return {
    nodes: applyDeterministicLayout(withDepth, scaled.dEdges, "tree_lr"), edges: scaled.dEdges, groups: [], panels: [], unresolved: [],
    notes: [{ kind: "scope", text: `call & data neighborhood from ${startId} (depth ≤ ${opts.callDepth})` }],
    layoutEngine: "dot", layoutDirection: "LR", totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: [],
  };
}

function deduplicateErEntities(entities: readonly SchemaEntityRow[]): ReadonlyArray<{ readonly primary: SchemaEntityRow; readonly allIds: readonly string[]; readonly orms: readonly string[] }> {
  const nonEnums = entities.filter((e) => e.kind.toLowerCase() !== "enum");
  const byName = new Map<string, { primary: SchemaEntityRow; allIds: string[]; orms: Set<string> }>();
  for (const e of nonEnums) {
    const key = e.name.toLowerCase();
    const cur = byName.get(key);
    if (!cur) {
      byName.set(key, { primary: e, allIds: [e.id], orms: new Set([e.orm]) });
    } else {
      cur.allIds.push(e.id);
      cur.orms.add(e.orm);
      if (e.orm !== "sql" && cur.primary.orm === "sql") cur.primary = e;
    }
  }
  return [...byName.values()].sort((a, b) => a.primary.name.localeCompare(b.primary.name)).map((v) => ({ primary: v.primary, allIds: v.allIds, orms: [...v.orms] }));
}

export function buildErDiagram(data: DiagramSnapshotData): BuiltDiagramBody {
  const fieldsByEntity = new Map<string, string[]>();
  for (const f of data.schemaFields) {
    const list = fieldsByEntity.get(f.entity_id) ?? [];
    list.push(`${f.is_pk ? "PK " : ""}${f.name}: ${f.data_type}${f.is_nullable ? "?" : ""}`);
    fieldsByEntity.set(f.entity_id, list);
  }
  const merged = deduplicateErEntities(data.schemaEntities);
  const entityByName = new Map<string, string>();
  const nodes: DiagramNode[] = merged.map(({ primary, allIds, orms }) => {
    const nid = `entity:${primary.name}`;
    entityByName.set(primary.name.toLowerCase(), nid);
    const primaryFields = fieldsByEntity.get(primary.id) ?? [];
    const fallbackFields = primaryFields.length > 0 ? primaryFields : (allIds.map((id) => fieldsByEntity.get(id) ?? []).find((l) => l.length > 0) ?? []);
    const base = buildEntityNode({ id: nid, label: `${primary.name} (${orms.join("+")})`, fill: "#9A6700", shape: "barrel", sourceId: primary.id, sourceIds: allIds });
    return { ...base, attrs: { entity: primary.name, orm: primary.orm, kind: primary.kind, source_path: primary.source_path, fields: fallbackFields } };
  });

  const seenRel = new Set<string>();
  const edges: DiagramEdge[] = [];
  for (const r of data.schemaRelations) {
    const src = entityByName.get(r.from_entity.toLowerCase());
    const tgt = entityByName.get(r.to_entity.toLowerCase());
    if (!src || !tgt) continue;
    const normFields = r.from_fields.map((f) => f.toLowerCase().replace(/[^a-z0-9]/g, "")).sort().join(",");
    const dedupKey = `${src}|${tgt}|${r.cardinality}|${normFields}`;
    if (seenRel.has(dedupKey)) continue;
    seenRel.add(dedupKey);
    edges.push({
      id: `rel:${r.id}`, source: src, target: tgt, kind: r.cardinality, weight: 1, count: 1,
      style: { color: "#0969DA", width: 2, dash: false, arrow: "vee" as const },
      attrs: { is_violation: false, severity: null, reason: null, evidence: [{ file: r.source_path, line: r.line }], label: `${r.cardinality} (${r.from_fields.join(",")})` },
      underlying_edge_ids: [], diff_status: null,
    });
  }
  return {
    nodes: applyDeterministicLayout(nodes, edges, "tree_lr"), edges, groups: [], panels: [], unresolved: [], notes: [],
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
    const ring = applyDeterministicLayout(scaleAndAggregateGraph(members, [], { ...opts, detailLevel: "file" }).dNodes, [], "circular");
    for (const rn of ring) {
      if (!allNodes.has(rn.id)) allNodes.set(rn.id, { ...rn, group: `Cycle #${c.cycle_id}`, position: { x: rn.position.x + (idx % 3) * 420, y: rn.position.y + Math.floor(idx / 3) * 420 } });
    }
    for (const eid of c.edge_ids) {
      const e = edgeMap.get(eid);
      if (e && !allEdges.has(e.id) && allNodes.has(e.source_id) && allNodes.has(e.target_id)) {
        const base = buildSimpleEdge(e);
        allEdges.set(e.id, { ...base, kind: c.through_barrel ? "cycle (via barrel)" : "cycle", style: { color: VIOLATION_PALETTE.high, width: 2.5, dash: c.through_barrel, arrow: "triangle" }, attrs: { ...base.attrs, is_violation: true, severity: base.attrs.severity ?? "high" } });
      }
    }
  });
  const nodes = [...allNodes.values()].sort((a, b) => a.id.localeCompare(b.id));
  const edges = [...allEdges.values()].sort((a, b) => a.id.localeCompare(b.id));
  return { nodes, edges, groups: [], panels, unresolved: [], notes: [], layoutEngine: "circo", layoutDirection: "CIRCULAR", totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: [] };
}

function classifyBoundaryTier(raw: GraphNodeRecord | undefined, dbLabel: string): { readonly zone: string; readonly tierLabel: string } {
  if (!raw || raw.kind === "db_model") return { zone: "server", tierLabel: `5. ${dbLabel} Models` };
  if (raw.execution_zone === "client" || raw.directive === "use client") return { zone: "client", tierLabel: "1. Client Components ('use client')" };
  if (raw.execution_zone === "shared") return { zone: "shared", tierLabel: "2. Shared / Isomorphic Modules" };
  if (raw.role === "page" || raw.role === "layout") return { zone: "server", tierLabel: "3. RSC Server Pages & Layouts" };
  if (raw.role === "route_handler" || raw.role === "server_action" || raw.role === "middleware") return { zone: "server", tierLabel: "4. API Routes & Server Actions" };
  return { zone: "server", tierLabel: "5. Server Domain & Data Services" };
}

export function buildServerClientBoundary(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const candidates = data.nodes.filter((n) => n.kind === "file" || n.kind === "db_model");
  const { nodes, edges, notes } = filterNodesAndEdges(candidates, data.edges, opts);
  const sig = collectArchitecturalSignals(data.nodes, data.edges, data.symbols);
  const rawMap = new Map(nodes.map((n) => [n.id, n]));
  const effectiveDetail = nodes.length <= 90 ? "file" : opts.detailLevel;
  const scaled = scaleAndAggregateGraph(nodes, edges, { ...opts, detailLevel: effectiveDetail });
  const groups: DiagramGroup[] = (["client", "shared", "server"] as const)
    .map((z) => ({ id: `zone:${z}`, label: `${z} zone`, kind: "zone" as const, member_count: nodes.filter((n) => (n.kind === "db_model" ? "server" : n.execution_zone) === z).length, expanded: true }))
    .filter((g) => g.member_count > 0);
  const zonedNodes = scaled.dNodes.map((n) => {
    const primaryRaw = rawMap.get(n.source_ids[0] ?? n.id);
    const { zone, tierLabel } = classifyBoundaryTier(primaryRaw, sig.dbStackLabel);
    return { ...n, group: tierLabel, attrs: { ...n.attrs, zone, execution_zone: zone, subzone: tierLabel } };
  });
  return {
    nodes: applyDeterministicLayout(zonedNodes, scaled.dEdges, "two_zones"), edges: scaled.dEdges, groups: [...groups, ...scaled.groups],
    panels: [], unresolved: [], notes: [...notes, ...scaled.notes], layoutEngine: "dot", layoutDirection: "LR",
    totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: [],
  };
}

function buildFlowAdjacency(edges: DiagramSnapshotData["edges"]): ReadonlyMap<string, GraphEdgeRecord[]> {
  const allowed = new Set(["api_call", "server_action_call", "db_access", "calls", "imports_runtime", "renders"]);
  const outAdj = new Map<string, GraphEdgeRecord[]>();
  for (const e of edges) {
    if (e.meta.factual_barrel_hop || e.is_type_only || !allowed.has(e.type)) continue;
    const list = outAdj.get(e.source_id) ?? [];
    list.push(e);
    outAdj.set(e.source_id, list);
  }
  return outAdj;
}

function collectMultiHopApiFlow(data: DiagramSnapshotData): { readonly touchedIds: Set<string>; readonly keptEdges: GraphEdgeRecord[] } {
  const nodeMap = new Map(data.nodes.map((n) => [n.id, n]));
  const directTypes = new Set(["api_call", "server_action_call", "db_access"]);
  const outAdj = buildFlowAdjacency(data.edges);
  const touched = new Set<string>();
  const edgeMap = new Map<string, GraphEdgeRecord>();
  const seeds: string[] = [];

  for (const n of data.nodes) {
    if (n.role === "route_handler" || n.role === "server_action") { touched.add(n.id); seeds.push(n.id); }
  }
  for (const e of data.edges) {
    if (directTypes.has(e.type)) { edgeMap.set(e.id, e); touched.add(e.source_id); touched.add(e.target_id); seeds.push(e.source_id, e.target_id); }
  }

  const depth = new Map<string, number>(seeds.map((s) => [s, 0]));
  const queue = [...new Set(seeds)];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const d = depth.get(cur) ?? 0;
    if (d >= 4) continue;
    for (const e of outAdj.get(cur) ?? []) {
      const tgt = nodeMap.get(e.target_id);
      if ((e.type === "renders" && nodeMap.get(cur)?.role !== "page") || !tgt || tgt.is_test || tgt.is_config) continue;
      edgeMap.set(e.id, e);
      touched.add(tgt.id);
      if (!depth.has(tgt.id)) { depth.set(tgt.id, d + 1); queue.push(tgt.id); }
    }
  }

  const callPairs = new Set([...edgeMap.values()].filter((e) => e.type === "calls").map((e) => `${e.source_id}|${e.target_id}`));
  const keptEdges = [...edgeMap.values()].filter((e) => !(e.type === "imports_runtime" && callPairs.has(`${e.source_id}|${e.target_id}`)));
  return { touchedIds: touched, keptEdges };
}

function resolveFlowStageGroup(raw: GraphNodeRecord | undefined, dbLabel: string): string {
  if (!raw || raw.kind === "db_model") return `5. ${dbLabel} Models`;
  if (raw.exports_db_client || raw.layer === "data") return `4. Repositories & ${dbLabel} Client`;
  if (raw.role === "route_handler" || raw.role === "server_action" || raw.role === "middleware") return "2. API Routes & Actions";
  if (raw.layer === "presentation" || raw.layer === "state") return "1. Client UI & Pages";
  return "3. Controllers, Services & Domain";
}

export function buildApiDataFlow(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const { touchedIds, keptEdges } = collectMultiHopApiFlow(data);
  const sig = collectArchitecturalSignals(data.nodes, data.edges, data.symbols);
  const relevantNodes = data.nodes.filter((n) => touchedIds.has(n.id));
  const rawMap = new Map(relevantNodes.map((n) => [n.id, n]));
  const { nodes, edges, notes } = filterNodesAndEdges(relevantNodes, keptEdges, { ...opts, detailLevel: "file" });
  const scaled = scaleAndAggregateGraph(nodes, edges, { ...opts, detailLevel: "file" }, { useSubsystems: true, separateLayers: true });
  const enriched = scaled.dNodes.map((dn) => {
    const raw = rawMap.get(dn.id);
    const stageNode = raw ?? rawMap.get(dn.source_ids[0] ?? "");
    const verbs = sig.routeVerbsByPath.get(dn.id);
    const tags = raw ? detectNodePatternTags(raw, sig) : [];
    const parts = [...(verbs && verbs.length > 0 ? [verbs.join(",")] : []), ...tags];
    const tagStr = parts.length > 0 ? ` [${parts.join(" · ")}]` : "";
    return { ...dn, label: `${dn.label}${tagStr}`, group: resolveFlowStageGroup(stageNode, sig.dbStackLabel) };
  });
  const apiUnresolved = data.unresolved.filter((u) => u.kind === "api_call_unmatched" || u.kind === "api_call_ambiguous");
  return {
    nodes: applyDeterministicLayout(enriched, scaled.dEdges, "flow_lr"), edges: scaled.dEdges, groups: scaled.groups, panels: [], unresolved: apiUnresolved,
    notes: apiUnresolved.length > 0 ? [...notes, ...scaled.notes, { kind: "unresolved", text: `${apiUnresolved.length} unresolved API call(s) shown in separate list below` }] : [...notes, ...scaled.notes],
    layoutEngine: "dot", layoutDirection: "LR", totalNodes: nodes.length, totalEdges: edges.length,
    estimatedReasons: apiUnresolved.length > 0 ? ["Unmatched API URLs listed separately; never promoted to edges."] : [],
  };
}
