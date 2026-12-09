import type { DiagramEdge, DiagramNode, GraphEdgeRecord, GraphNodeRecord } from "@gituni/contracts";
import { smartSubsystemBucket } from "./arch-patterns";
import { applyDeterministicLayout, filterNodesAndEdges, scaleAndAggregateGraph } from "./scale-and-layout";
import type { BuiltDiagramBody } from "./builders-wave1";
import { LAYER_PALETTE, VIOLATION_PALETTE, type DiagramSnapshotData, type NormalizedDiagramOptions } from "./types";

const SERVER_ONLY_PKG_RE = /^(?:pg|mysql2|sqlite3|better-sqlite3|@prisma\/client|prisma|drizzle-orm|mongoose|typeorm|sequelize|ioredis|redis|jsonwebtoken|bcryptjs|bcrypt|argon2|nodemailer|stripe|@aws-sdk\/)/i;

function makeExternalNode(n: GraphNodeRecord): DiagramNode {
  const isServerSdk = SERVER_ONLY_PKG_RE.test(n.label);
  return {
    id: n.id, kind: "external", label: n.label, group: isServerSdk ? "Server / DB SDKs" : "Third-Party Packages",
    position: { x: 0, y: 0 }, size: 32,
    style: { fill: isServerSdk ? "#FEF3C7" : "#F1F5F9", stroke: isServerSdk ? "#D97706" : "#64748B", shape: "hexagon", dash: false, opacity: 1, badges: isServerSdk ? ["sdk"] : [] },
    attrs: { path: n.path, layer: isServerSdk ? "data" : "shared", is_server_sdk: isServerSdk },
    source_ids: [n.id], diff_status: null,
  };
}

export function buildApiRequestSequence(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const entryTypes = new Set(["api_call", "server_action_call"]);
  const downTypes = new Set(["db_access", "calls", "imports_runtime"]);
  const primary = data.edges.filter((e) => entryTypes.has(e.type) || e.type === "db_access");
  const touched = new Set<string>();
  const seeds: string[] = [];
  for (const e of primary) { touched.add(e.source_id); touched.add(e.target_id); seeds.push(e.source_id, e.target_id); }
  for (const n of data.nodes) if (n.role === "route_handler" || n.role === "server_action") { touched.add(n.id); seeds.push(n.id); }

  const outAdj = new Map<string, GraphEdgeRecord[]>();
  for (const e of data.edges) {
    if (!downTypes.has(e.type) || e.meta.factual_barrel_hop || e.is_type_only) continue;
    const list = outAdj.get(e.source_id) ?? [];
    list.push(e);
    outAdj.set(e.source_id, list);
  }
  const extraEdges: GraphEdgeRecord[] = [];
  const depth = new Map<string, number>(seeds.map((s) => [s, 0]));
  const queue = [...new Set(seeds)];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const d = depth.get(cur) ?? 0;
    if (d >= 4) continue;
    for (const e of outAdj.get(cur) ?? []) {
      extraEdges.push(e);
      touched.add(e.target_id);
      if (!depth.has(e.target_id)) { depth.set(e.target_id, d + 1); queue.push(e.target_id); }
    }
  }
  const allMap = new Map([...primary, ...extraEdges].map((e) => [e.id, e]));
  const callPairs = new Set([...allMap.values()].filter((e) => e.type === "calls").map((e) => `${e.source_id}|${e.target_id}`));
  const combined = [...allMap.values()].filter((e) => !(e.type === "imports_runtime" && callPairs.has(`${e.source_id}|${e.target_id}`)));
  const { nodes, edges, notes } = filterNodesAndEdges(data.nodes.filter((n) => touched.has(n.id)), combined, { ...opts, detailLevel: "file" });
  const scaled = scaleAndAggregateGraph(nodes, edges, { ...opts, detailLevel: "file" });
  return {
    nodes: applyDeterministicLayout(scaled.dNodes, scaled.dEdges, "flow_lr"), edges: scaled.dEdges, groups: [], panels: [], unresolved: [],
    notes: [...notes, { kind: "sequence", text: "Ordered request trace: Client UI → Route Handler / Action → Controller / Service → Repository → Database." }],
    layoutEngine: "dot", layoutDirection: "LR", totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: [],
  };
}

export function buildExternalPackagesDiagram(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const extEdges = data.edges.filter((e) => e.type === "external_use");
  const nodeMap = new Map(data.nodes.map((n) => [n.id, n]));
  const pkgCounts = new Map<string, number>();
  for (const e of extEdges) pkgCounts.set(e.target_id, (pkgCounts.get(e.target_id) ?? 0) + e.weight);
  const topPkgs = new Set([...pkgCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 28).map(([id]) => id));

  const layerFiles = new Map<string, Set<string>>();
  const pairEdges = new Map<string, { readonly layer: string; readonly pkgId: string; readonly ids: string[]; weight: number; leak: boolean }>();
  for (const e of extEdges) {
    if (!topPkgs.has(e.target_id)) continue;
    const src = nodeMap.get(e.source_id);
    const pkg = nodeMap.get(e.target_id);
    if (!src || !pkg || (!opts.showTests && (src.is_test || src.is_config))) continue;
    const layer = src.layer || "unknown";
    const fSet = layerFiles.get(layer) ?? new Set<string>();
    fSet.add(src.id);
    layerFiles.set(layer, fSet);
    const key = `${layer}->${pkg.id}`;
    const cur = pairEdges.get(key) ?? { layer, pkgId: pkg.id, ids: [], weight: 0, leak: layer === "presentation" && SERVER_ONLY_PKG_RE.test(pkg.label) };
    cur.ids.push(e.id);
    cur.weight += e.weight;
    pairEdges.set(key, cur);
  }

  const dNodes: DiagramNode[] = [
    ...[...layerFiles.entries()].map(([layer, fSet]): DiagramNode => ({
      id: `layer:${layer}`, kind: "group", label: `${layer} (${fSet.size} files)`, group: "Internal Layers",
      position: { x: 0, y: 0 }, size: 38,
      style: { fill: LAYER_PALETTE[layer] ?? "#64748B", stroke: "#1F2328", shape: "round-rectangle", dash: false, opacity: 1, badges: [] },
      attrs: { layer }, source_ids: [...fSet], diff_status: null,
    })),
    ...[...topPkgs].map((pid) => nodeMap.get(pid)).filter((n): n is GraphNodeRecord => Boolean(n)).map(makeExternalNode),
  ];
  const dEdges: DiagramEdge[] = [...pairEdges.values()].map((p) => ({
    id: `ext:${p.layer}->${p.pkgId}`, source: `layer:${p.layer}`, target: p.pkgId, kind: p.leak ? "UI→SDK leak" : "uses",
    weight: p.weight, count: p.ids.length,
    style: { color: p.leak ? VIOLATION_PALETTE.high : "#6E7781", width: p.leak ? 2.5 : 1.5, dash: false, arrow: "triangle" },
    attrs: { is_violation: p.leak, severity: p.leak ? "high" : null, reason: p.leak ? "Presentation layer directly imports a server/DB SDK." : null, evidence: [] },
    underlying_edge_ids: p.ids, diff_status: null,
  }));
  return {
    nodes: applyDeterministicLayout(dNodes, dEdges, "tree_lr"), edges: dEdges, groups: [], panels: [], unresolved: [],
    notes: [{ kind: "scope", text: `Showing top ${topPkgs.size} external npm packages grouped by consuming architectural layer.` }],
    layoutEngine: "dot", layoutDirection: "LR", totalNodes: dNodes.length, totalEdges: dEdges.length, estimatedReasons: [],
  };
}

export function buildStateHookFlow(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const stateEdgeTypes = new Set(["context_use", "uses_hook"]);
  const stateIds = new Set(data.nodes.filter((n) => n.kind === "file" && n.layer === "state").map((n) => n.id));
  const relEdges = data.edges.filter((e) => stateEdgeTypes.has(e.type) || (!e.meta.factual_barrel_hop && (stateIds.has(e.source_id) || stateIds.has(e.target_id))));
  const touched = new Set<string>(stateIds);
  for (const e of relEdges) { touched.add(e.source_id); touched.add(e.target_id); }
  const { nodes, edges, notes } = filterNodesAndEdges(data.nodes.filter((n) => n.kind === "file" && touched.has(n.id)), relEdges, { ...opts, detailLevel: "file" });
  const scaled = scaleAndAggregateGraph(nodes, edges, { ...opts, detailLevel: "file" });
  return {
    nodes: applyDeterministicLayout(scaled.dNodes, scaled.dEdges, "tree_lr"), edges: scaled.dEdges, groups: scaled.groups, panels: [], unresolved: [],
    notes: [...notes, ...scaled.notes], layoutEngine: "dot", layoutDirection: "LR", totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: [],
  };
}

export function buildTypeContractsDiagram(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const typeEdges = data.edges.filter((e) => e.type === "imports_type" || e.is_type_only);
  const touched = new Set<string>();
  for (const e of typeEdges) { touched.add(e.source_id); touched.add(e.target_id); }
  const typeOpts: NormalizedDiagramOptions = { ...opts, showTypeOnly: true };
  const { nodes, edges, notes } = filterNodesAndEdges(data.nodes.filter((n) => n.kind === "file" && touched.has(n.id)), typeEdges, typeOpts);
  const scaled = scaleAndAggregateGraph(nodes, edges, typeOpts);
  return {
    nodes: applyDeterministicLayout(scaled.dNodes, scaled.dEdges, "hierarchical"), edges: scaled.dEdges, groups: scaled.groups, panels: [], unresolved: [],
    notes: [...notes, { kind: "contracts", text: "Compile-time TypeScript type-only imports (zero runtime coupling)." }],
    layoutEngine: "dot", layoutDirection: "TB", totalNodes: nodes.length, totalEdges: edges.length, estimatedReasons: [],
  };
}

function collectModuleCoupling(files: readonly GraphNodeRecord[], edges: DiagramSnapshotData["edges"]) {
  const filesByBucket = new Map<string, string[]>();
  const bucketById = new Map<string, string>();
  for (const f of files) {
    const b = smartSubsystemBucket(f);
    bucketById.set(f.id, b);
    const list = filesByBucket.get(b) ?? [];
    list.push(f.id);
    filesByBucket.set(b, list);
  }
  const ca = new Map<string, number>();
  const ce = new Map<string, number>();
  const pairs = new Map<string, { readonly src: string; readonly tgt: string; readonly ids: string[]; weight: number }>();
  for (const e of edges) {
    if (e.meta.factual_barrel_hop || e.is_type_only || e.type === "route_wraps" || e.type === "external_use") continue;
    const a = bucketById.get(e.source_id);
    const b = bucketById.get(e.target_id);
    if (!a || !b || a === b) continue;
    ce.set(a, (ce.get(a) ?? 0) + 1);
    ca.set(b, (ca.get(b) ?? 0) + 1);
    const k = `${a}->${b}`;
    const cur = pairs.get(k) ?? { src: a, tgt: b, ids: [], weight: 0 };
    cur.ids.push(e.id);
    cur.weight += e.weight;
    pairs.set(k, cur);
  }
  return { filesByBucket, ca, ce, pairs };
}

export function buildModuleInstabilityDiagram(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const files = data.nodes.filter((n) => n.kind === "file" && (opts.showTests || (!n.is_test && !n.is_config)));
  const { filesByBucket, ca, ce, pairs } = collectModuleCoupling(files, data.edges);
  const instabilityOf = (b: string) => {
    const fanIn = ca.get(b) ?? 0;
    const fanOut = ce.get(b) ?? 0;
    return fanIn + fanOut > 0 ? Number((fanOut / (fanIn + fanOut)).toFixed(2)) : 0;
  };
  const dNodes: DiagramNode[] = [...filesByBucket.entries()].map(([b, fIds]) => {
    const inst = instabilityOf(b);
    const zone = inst <= 0.35 ? "Stable Core (I ≤ 0.35)" : inst >= 0.7 ? "Unstable Edge (I ≥ 0.70)" : "Balanced (0.35 < I < 0.70)";
    return {
      id: `mod:${b}`, kind: "group", label: `${b} (I=${inst.toFixed(2)})`, group: zone,
      position: { x: 0, y: 0 }, size: 36,
      style: { fill: inst <= 0.35 ? "#DCFCE7" : inst >= 0.7 ? "#FEE2E2" : "#DBEAFE", stroke: "#1F2328", shape: "round-rectangle", dash: false, opacity: 1, badges: inst >= 0.85 ? ["risk"] : [] },
      attrs: { layer: inst <= 0.35 ? "logic" : inst >= 0.7 ? "presentation" : "shared", instability: inst, fan_in: ca.get(b) ?? 0, fan_out: ce.get(b) ?? 0 },
      source_ids: fIds, diff_status: null,
    };
  });
  const dEdges: DiagramEdge[] = [...pairs.values()].map((p) => {
    const sdpViol = instabilityOf(p.src) <= 0.35 && instabilityOf(p.tgt) >= 0.7;
    return {
      id: `sdp:${p.src}->${p.tgt}`, source: `mod:${p.src}`, target: `mod:${p.tgt}`, kind: sdpViol ? "SDP violation" : "depends",
      weight: p.weight, count: p.ids.length,
      style: { color: sdpViol ? VIOLATION_PALETTE.high : "#6E7781", width: sdpViol ? 2.5 : 1.5, dash: false, arrow: "triangle" },
      attrs: { is_violation: sdpViol, severity: sdpViol ? "medium" : null, reason: sdpViol ? "Stable Dependencies Principle: stable module depends on unstable module." : null, evidence: [] },
      underlying_edge_ids: p.ids, diff_status: null,
    };
  });
  return {
    nodes: applyDeterministicLayout(dNodes, dEdges, "hierarchical"), edges: dEdges, groups: [], panels: [], unresolved: [],
    notes: [{ kind: "sdp", text: "Robert C. Martin Instability I = Ce / (Ca + Ce). Red edges mark Stable Dependencies Principle violations." }],
    layoutEngine: "dot", layoutDirection: "TB", totalNodes: dNodes.length, totalEdges: dEdges.length, estimatedReasons: [],
  };
}
