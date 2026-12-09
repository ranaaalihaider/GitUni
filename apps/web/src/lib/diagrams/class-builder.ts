import type { CodeSymbolRecord, DiagramEdge, DiagramNode, GraphNodeRecord } from "@gituni/contracts";
import { applyDeterministicLayout, filterNodesAndEdges, scaleAndAggregateGraph } from "./scale-and-layout";
import type { BuiltDiagramBody } from "./builders-wave1";
import { LAYER_PALETTE, type DiagramSnapshotData, type NormalizedDiagramOptions } from "./types";

const MAX_CLASS_NODES = 48;
const CONTAINER_RE = /(Props|State|Context|Config|Options|Payload|Params|Response|Store|Service|Client|Provider|Manager|Controller)$/;

function baseTypeName(raw: string): string {
  return raw.split("<")[0]!.split(".").pop()!.trim();
}

function collectCandidatePool(data: DiagramSnapshotData, allowedPaths: ReadonlySet<string>): readonly CodeSymbolRecord[] {
  const primary = data.symbols.filter(
    (s) => allowedPaths.has(s.path) && (s.kind === "class" || s.kind === "interface" || s.kind === "enum")
  );
  const pool = primary.length >= 3
    ? primary
    : [...primary, ...data.symbols.filter((s) => allowedPaths.has(s.path) && s.kind === "type" && s.exported)];

  const seen = new Set<string>();
  return pool.filter((s) => {
    const key = `${s.path}::${s.name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const KIND_WEIGHT: Readonly<Record<string, number>> = { class: 22, interface: 16, enum: 10, type: 5 };

function computeClassFileDegree(pathsInPool: ReadonlySet<string>, edges: DiagramSnapshotData["edges"]): ReadonlyMap<string, number> {
  const fileDegree = new Map<string, number>();
  for (const e of edges) {
    if (e.meta.factual_barrel_hop || e.type === "route_wraps" || e.source_id === e.target_id) continue;
    if (!pathsInPool.has(e.source_id) || !pathsInPool.has(e.target_id)) continue;
    fileDegree.set(e.source_id, (fileDegree.get(e.source_id) ?? 0) + 1);
    fileDegree.set(e.target_id, (fileDegree.get(e.target_id) ?? 0) + 1);
  }
  return fileDegree;
}

function scoreSingleSymbol(
  s: CodeSymbolRecord,
  namesInPool: ReadonlySet<string>,
  parentReferenced: ReadonlySet<string>,
  fileDegree: ReadonlyMap<string, number>
): number {
  const hasInternalParent = Boolean(s.extends_name && namesInPool.has(baseTypeName(s.extends_name)));
  const hasInternalImpl = s.implements_names.some((i) => namesInPool.has(baseTypeName(i)));
  const extScore = hasInternalParent || hasInternalImpl ? 70 : s.extends_name ? 15 : 0;
  return (
    (parentReferenced.has(s.name) ? 80 : 0) +
    extScore +
    Math.min(35, (fileDegree.get(s.path) ?? 0) * 10) +
    (KIND_WEIGHT[s.kind] ?? 5) +
    (s.exported ? 8 : 0) +
    Math.min(10, s.members.length)
  );
}

function buildConnectivityScores(pool: readonly CodeSymbolRecord[], data: DiagramSnapshotData): ReadonlyMap<string, number> {
  const namesInPool = new Set(pool.map((s) => s.name));
  const fileDegree = computeClassFileDegree(new Set(pool.map((s) => s.path)), data.edges);
  const parentReferenced = new Set<string>();
  for (const s of pool) {
    if (s.extends_name && namesInPool.has(baseTypeName(s.extends_name))) parentReferenced.add(baseTypeName(s.extends_name));
    for (const impl of s.implements_names) if (namesInPool.has(baseTypeName(impl))) parentReferenced.add(baseTypeName(impl));
  }
  const scores = new Map<string, number>();
  for (const s of pool) scores.set(`${s.path}::${s.name}`, scoreSingleSymbol(s, namesInPool, parentReferenced, fileDegree));
  return scores;
}

function pickConnectedClassSymbols(data: DiagramSnapshotData, allowedPaths: ReadonlySet<string>): readonly CodeSymbolRecord[] {
  const pool = collectCandidatePool(data, allowedPaths);
  const scores = buildConnectivityScores(pool, data);
  const ranked = [...pool].sort(
    (a, b) => (scores.get(`${b.path}::${b.name}`) ?? 0) - (scores.get(`${a.path}::${a.name}`) ?? 0) || a.name.localeCompare(b.name) || a.path.localeCompare(b.path)
  );
  const byName = new Map<string, CodeSymbolRecord>();
  for (const s of ranked) if (!byName.has(s.name)) byName.set(s.name, s);

  const selected: CodeSymbolRecord[] = [];
  const chosenKeys = new Set<string>();
  const addSym = (s: CodeSymbolRecord) => {
    const k = `${s.path}::${s.name}`;
    if (chosenKeys.has(k) || selected.length >= MAX_CLASS_NODES) return;
    chosenKeys.add(k);
    selected.push(s);
  };

  for (const s of ranked) {
    if (selected.length >= MAX_CLASS_NODES) break;
    addSym(s);
    if (s.extends_name) { const p = byName.get(baseTypeName(s.extends_name)); if (p) addSym(p); }
    for (const impl of s.implements_names) { const p = byName.get(baseTypeName(impl)); if (p) addSym(p); }
  }
  return selected;
}

function buildMethodsByOwner(symbols: readonly CodeSymbolRecord[]): ReadonlyMap<string, readonly string[]> {
  const map = new Map<string, string[]>();
  for (const s of symbols) {
    if (s.kind !== "method" || !s.parent_symbol) continue;
    const key = `${s.path}::${s.parent_symbol}`;
    const list = map.get(key) ?? [];
    list.push(`${s.name}()`);
    map.set(key, list);
  }
  return map;
}

interface EdgeCollector {
  readonly edges: DiagramEdge[];
  readonly push: (spec: { readonly source: string; readonly target: string; readonly kind: string; readonly color: string; readonly dash: boolean }) => void;
}

function createEdgeCollector(): EdgeCollector {
  const edges: DiagramEdge[] = [];
  const seen = new Set<string>();
  return {
    edges,
    push(spec) {
      if (spec.source === spec.target || edges.length >= 140) return;
      const key = `${spec.source}|${spec.target}|${spec.kind}`;
      if (seen.has(key)) return;
      seen.add(key);
      edges.push({
        id: `cls:${key}`, source: spec.source, target: spec.target, kind: spec.kind, weight: 1, count: 1,
        style: { color: spec.color, width: spec.kind === "uses" ? 1.5 : 2.2, dash: spec.dash, arrow: "triangle" },
        attrs: { is_violation: false, severity: null, reason: null, evidence: [] },
        underlying_edge_ids: [], diff_status: null,
      });
    },
  };
}

function addSymbolDirectEdges(
  chosen: readonly CodeSymbolRecord[],
  idOf: ReadonlyMap<string, string>,
  bySimpleName: ReadonlyMap<string, string>,
  col: EdgeCollector
): void {
  for (const s of chosen) {
    const srcId = idOf.get(`${s.path}::${s.name}`)!;
    if (s.extends_name) {
      const target = bySimpleName.get(baseTypeName(s.extends_name));
      if (target) col.push({ source: srcId, target, kind: "extends", color: "#0969DA", dash: false });
    }
    for (const impl of s.implements_names) {
      const target = bySimpleName.get(baseTypeName(impl));
      if (target) col.push({ source: srcId, target, kind: "implements", color: "#1A7F37", dash: true });
    }
    for (const m of s.members) {
      const refs = Array.isArray(m.refTypes) ? (m.refTypes as string[]) : [];
      for (const r of refs) {
        const target = bySimpleName.get(baseTypeName(r));
        if (target) col.push({ source: srcId, target, kind: "composes", color: "#8250DF", dash: false });
      }
    }
  }
}

function addCoLocatedAndImportEdges(
  chosen: readonly CodeSymbolRecord[],
  idOf: ReadonlyMap<string, string>,
  data: DiagramSnapshotData,
  col: EdgeCollector
): void {
  const byFile = new Map<string, CodeSymbolRecord[]>();
  for (const s of chosen) {
    const list = byFile.get(s.path) ?? [];
    list.push(s);
    byFile.set(s.path, list);
  }

  for (const list of byFile.values()) {
    if (list.length < 2) continue;
    const container = list.find((s) => CONTAINER_RE.test(s.name)) ?? list.find((s) => s.kind === "class") ?? list[0]!;
    const containerId = idOf.get(`${container.path}::${container.name}`)!;
    for (const sibling of list) {
      if (sibling === container) continue;
      const sibId = idOf.get(`${sibling.path}::${sibling.name}`)!;
      col.push({ source: containerId, target: sibId, kind: "composes", color: "#8250DF", dash: false });
    }
  }

  for (const e of data.edges) {
    if (e.meta.factual_barrel_hop || e.type === "route_wraps") continue;
    const srcSyms = byFile.get(e.source_id);
    const tgtSyms = byFile.get(e.target_id);
    if (!srcSyms || !tgtSyms || e.source_id === e.target_id) continue;
    const srcPrimary = srcSyms.find((s) => s.exported) ?? srcSyms[0]!;
    const tgtPrimary = tgtSyms.find((s) => s.exported) ?? tgtSyms[0]!;
    const kind = e.type === "extends" || e.type === "implements" ? e.type : "uses";
    col.push({
      source: idOf.get(`${srcPrimary.path}::${srcPrimary.name}`)!,
      target: idOf.get(`${tgtPrimary.path}::${tgtPrimary.name}`)!,
      kind, color: kind === "uses" ? "#6E7781" : "#0969DA", dash: kind !== "extends",
    });
  }
}

function buildFallbackFileClassDiagram(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const linkEdges = data.edges.filter((e) => e.type === "extends" || e.type === "implements");
  const touched = new Set<string>();
  for (const e of linkEdges) { touched.add(e.source_id); touched.add(e.target_id); }
  const { nodes, edges, notes } = filterNodesAndEdges(data.nodes.filter((n) => touched.has(n.id)), linkEdges, { ...opts, detailLevel: "file", showTypeOnly: true });
  const scaled = scaleAndAggregateGraph(nodes, edges, { ...opts, detailLevel: "file" });
  const classNodes = scaled.dNodes.map((n) => ({
    ...n, kind: "class" as const, style: { ...n.style, shape: "rectangle" as const },
    attrs: { ...n.attrs, stereotype: "class", path: n.id, members: [], methods: [] },
  }));
  return {
    nodes: applyDeterministicLayout(classNodes, scaled.dEdges, "hierarchical"),
    edges: scaled.dEdges, groups: [], panels: [], unresolved: [], notes,
    layoutEngine: "dot", layoutDirection: "TB", totalNodes: classNodes.length, totalEdges: scaled.dEdges.length, estimatedReasons: [],
  };
}

function extractMemberLists(
  sym: CodeSymbolRecord,
  fallbackMethods: readonly string[]
): { readonly fields: readonly string[]; readonly methods: readonly string[] } {
  const fields: string[] = [];
  const methods: string[] = [];
  for (const m of sym.members) {
    const rawName = typeof m.name === "string" ? m.name : null;
    if (!rawName || rawName === "<computed>") continue;
    const vis = m.visibility === "private" ? "-" : m.visibility === "protected" ? "#" : "+";
    if (m.kind === "method") methods.push(`${vis}${rawName}`);
    else fields.push(`${vis}${rawName}`);
  }
  for (const fm of fallbackMethods) {
    const clean = fm.replace(/\(\)$/, "");
    if (!methods.some((x) => x.endsWith(clean))) methods.push(`+${clean}`);
  }
  return { fields: fields.slice(0, 10), methods: methods.slice(0, 8) };
}

export function buildRichClassDiagram(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const fileNodes = data.nodes.filter((n) => n.kind === "file" && (opts.showTests || (!n.is_test && !n.is_config)));
  const fileMap = new Map<string, GraphNodeRecord>(fileNodes.map((n) => [n.id, n]));
  const chosen = pickConnectedClassSymbols(data, new Set(fileMap.keys()));
  if (chosen.length === 0) return buildFallbackFileClassDiagram(data, opts);

  const methodsByOwner = buildMethodsByOwner(data.symbols);
  const idOf = new Map<string, string>();
  const bySimpleName = new Map<string, string>();
  const rawNodes: DiagramNode[] = chosen.map((s) => {
    const nid = `sym:${s.path}::${s.name}`;
    idOf.set(`${s.path}::${s.name}`, nid);
    if (!bySimpleName.has(s.name)) bySimpleName.set(s.name, nid);
    const file = fileMap.get(s.path);
    const layer = file?.layer ?? "unknown";
    const fill = s.kind === "class" ? "#0969DA" : s.kind === "interface" ? "#1A7F37" : s.kind === "enum" ? "#9A6700" : (LAYER_PALETTE[layer] ?? "#6E7781");
    const { fields, methods } = extractMemberLists(s, methodsByOwner.get(`${s.path}::${s.name}`) ?? []);
    return {
      id: nid, kind: "class", label: s.name, group: file?.folder || null, position: { x: 0, y: 0 }, size: 36,
      style: { fill, stroke: "#1F2328", shape: "rectangle", dash: s.kind === "interface" || s.kind === "type", opacity: 1, badges: [s.kind] },
      attrs: { stereotype: s.kind, path: s.path, layer, members: fields, methods, extends_name: s.extends_name, implements_names: s.implements_names },
      source_ids: [s.path], diff_status: null,
    };
  });

  const col = createEdgeCollector();
  addSymbolDirectEdges(chosen, idOf, bySimpleName, col);
  addCoLocatedAndImportEdges(chosen, idOf, data, col);
  const totalEligible = data.symbols.filter((s) => fileMap.has(s.path) && (s.kind === "class" || s.kind === "interface" || s.kind === "enum")).length;
  const notes = totalEligible > MAX_CLASS_NODES
    ? [{ kind: "scope", text: `Showing top ${chosen.length} connected classes/interfaces out of ${totalEligible}.` }]
    : [];
  return {
    nodes: applyDeterministicLayout(rawNodes, col.edges, "hierarchical"),
    edges: col.edges, groups: [], panels: [], unresolved: [], notes,
    layoutEngine: "dot", layoutDirection: "TB", totalNodes: Math.max(totalEligible, chosen.length), totalEdges: col.edges.length, estimatedReasons: [],
  };
}
