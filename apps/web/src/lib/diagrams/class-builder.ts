import type { CodeSymbolRecord, DiagramEdge, DiagramNode, GraphNodeRecord } from "@gituni/contracts";
import { applyDeterministicLayout, filterNodesAndEdges, scaleAndAggregateGraph } from "./scale-and-layout";
import type { BuiltDiagramBody } from "./builders-wave1";
import { LAYER_PALETTE, type DiagramSnapshotData, type NormalizedDiagramOptions } from "./types";

const MAX_CLASS_NODES = 64;
const RICH_SYMBOL_KINDS = new Set(["class", "interface", "enum", "service_object", "repository_object"]);
const KIND_WEIGHT: Readonly<Record<string, number>> = { class: 26, service_object: 24, repository_object: 24, module: 22, interface: 18, enum: 12, type: 11 };

function baseTypeName(raw: string): string {
  return raw.split("<")[0]!.split(".").pop()!.trim();
}

function synthesizeProceduralModules(data: DiagramSnapshotData, allowedPaths: ReadonlySet<string>, existingRichPaths: ReadonlySet<string>): CodeSymbolRecord[] {
  const fnsByFile = new Map<string, CodeSymbolRecord[]>();
  for (const s of data.symbols) {
    const isTopFn = (s.kind === "function" && s.exported) || (s.kind === "method" && !s.parent_symbol);
    if (!isTopFn || !allowedPaths.has(s.path) || existingRichPaths.has(s.path)) continue;
    if (/(?:^|\/)(?:app|pages)\//.test(s.path)) continue;
    const list = fnsByFile.get(s.path) ?? [];
    list.push(s);
    fnsByFile.set(s.path, list);
  }
  const out: CodeSymbolRecord[] = [];
  for (const [pathStr, fns] of fnsByFile.entries()) {
    const isMonolith = /Monolith/i.test(pathStr);
    if (!isMonolith && fns.length < 3) continue;
    const baseName = (pathStr.split("/").pop() ?? "Module").replace(/\.[^.]+$/, "");
    const members = fns.slice(0, 12).map((fn) => {
      const sig = fn.members[0];
      return {
        name: fn.name, kind: "method", visibility: "public",
        paramSig: typeof sig?.paramSig === "string" ? sig.paramSig : "",
        typeText: typeof sig?.typeText === "string" ? sig.typeText : null,
        refTypes: Array.isArray(sig?.refTypes) ? sig.refTypes : [],
      };
    });
    out.push({
      path: pathStr, kind: isMonolith ? "monolith" : "module", name: baseName,
      start_line: 1, end_line: 1, start_col: 0, exported: true, loc: fns.reduce((a, b) => a + b.loc, 0),
      cc: 1, cognitive: 0, params: 0, statements: 0, max_nesting: 0, parent_symbol: null, extends_name: null, implements_names: [], members,
    });
  }
  return out;
}

function collectCandidatePool(data: DiagramSnapshotData, allowedPaths: ReadonlySet<string>): readonly CodeSymbolRecord[] {
  const rich = data.symbols.filter((s) => allowedPaths.has(s.path) && (RICH_SYMBOL_KINDS.has(s.kind) || (s.kind === "type" && s.exported)));
  const hasExecutableModule = new Set(rich.filter((s) => s.kind === "class" || s.kind === "service_object" || s.kind === "repository_object").map((s) => s.path));
  const syntheticModules = synthesizeProceduralModules(data, allowedPaths, hasExecutableModule);
  const seen = new Set<string>();
  return [...rich, ...syntheticModules].filter((s) => {
    if (!s.exported && s.name === "Props") return false;
    const key = `${s.path}::${s.name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function collectReferencedNames(pool: readonly CodeSymbolRecord[], namesInPool: ReadonlySet<string>): ReadonlySet<string> {
  const referenced = new Set<string>();
  for (const s of pool) {
    if (s.extends_name && namesInPool.has(baseTypeName(s.extends_name))) referenced.add(baseTypeName(s.extends_name));
    for (const i of s.implements_names) if (namesInPool.has(baseTypeName(i))) referenced.add(baseTypeName(i));
    for (const m of s.members) {
      const refs = Array.isArray(m.refTypes) ? (m.refTypes as string[]) : [];
      for (const r of refs) if (namesInPool.has(baseTypeName(r))) referenced.add(baseTypeName(r));
    }
  }
  return referenced;
}

function scorePoolSymbols(pool: readonly CodeSymbolRecord[], edges: DiagramSnapshotData["edges"]): ReadonlyMap<string, number> {
  const namesInPool = new Set(pool.map((s) => s.name));
  const pathsInPool = new Set(pool.map((s) => s.path));
  const fileDeg = new Map<string, number>();
  for (const e of edges) {
    if (!e.meta.factual_barrel_hop && e.type !== "route_wraps" && e.source_id !== e.target_id && pathsInPool.has(e.source_id) && pathsInPool.has(e.target_id)) {
      fileDeg.set(e.source_id, (fileDeg.get(e.source_id) ?? 0) + 1);
      fileDeg.set(e.target_id, (fileDeg.get(e.target_id) ?? 0) + 1);
    }
  }
  const referenced = collectReferencedNames(pool, namesInPool);
  const scores = new Map<string, number>();
  for (const s of pool) {
    const hasLink = Boolean((s.extends_name && namesInPool.has(baseTypeName(s.extends_name))) || s.implements_names.some((i) => namesInPool.has(baseTypeName(i))));
    const score = (referenced.has(s.name) ? 65 : 0) + (hasLink ? 60 : 0) + Math.min(35, (fileDeg.get(s.path) ?? 0) * 8) + (KIND_WEIGHT[s.kind] ?? 10) + (s.exported ? 10 : 0) + Math.min(10, s.members.length);
    scores.set(`${s.path}::${s.name}`, score);
  }
  return scores;
}

function pickConnectedClassSymbols(data: DiagramSnapshotData, allowedPaths: ReadonlySet<string>): { readonly chosen: readonly CodeSymbolRecord[]; readonly totalPool: number } {
  const pool = collectCandidatePool(data, allowedPaths);
  const scores = scorePoolSymbols(pool, data.edges);
  const ranked = [...pool].sort((a, b) => (scores.get(`${b.path}::${b.name}`) ?? 0) - (scores.get(`${a.path}::${a.name}`) ?? 0) || a.name.localeCompare(b.name));
  const byName = new Map<string, CodeSymbolRecord>();
  for (const s of ranked) if (!byName.has(s.name)) byName.set(s.name, s);
  const selected: CodeSymbolRecord[] = [];
  const chosenKeys = new Set<string>();
  const addSym = (s: CodeSymbolRecord) => {
    const k = `${s.path}::${s.name}`;
    if (!chosenKeys.has(k) && selected.length < MAX_CLASS_NODES) { chosenKeys.add(k); selected.push(s); }
  };
  for (const s of ranked) {
    if (selected.length >= MAX_CLASS_NODES) break;
    addSym(s);
    if (s.extends_name) { const p = byName.get(baseTypeName(s.extends_name)); if (p) addSym(p); }
    for (const impl of s.implements_names) { const p = byName.get(baseTypeName(impl)); if (p) addSym(p); }
  }
  return { chosen: selected, totalPool: pool.length };
}

function formatTypedMembers(sym: CodeSymbolRecord, fallbackMethods: readonly string[]): { readonly fields: readonly string[]; readonly methods: readonly string[] } {
  const fields: string[] = [];
  const methods: string[] = [];
  for (const m of sym.members) {
    const rawName = typeof m.name === "string" ? m.name : null;
    if (!rawName || rawName === "<computed>" || rawName === "<alias>") continue;
    const vis = m.visibility === "private" ? "-" : m.visibility === "protected" ? "#" : "+";
    const tText = typeof m.typeText === "string" && m.typeText ? `: ${m.typeText}` : "";
    if (m.kind === "method") {
      const pSig = typeof m.paramSig === "string" ? m.paramSig : "";
      methods.push(`${vis}${rawName}(${pSig})${tText}`);
    } else {
      fields.push(`${vis}${rawName}${tText}`);
    }
  }
  for (const fm of fallbackMethods) {
    const clean = fm.replace(/\(\)$/, "");
    if (!methods.some((x) => x.slice(1).startsWith(`${clean}(`))) methods.push(`+${clean}()`);
  }
  return { fields: fields.slice(0, 14), methods: methods.slice(0, 12) };
}

interface EdgeCollector {
  readonly edges: DiagramEdge[];
  readonly push: (spec: { readonly source: string; readonly target: string; readonly kind: string; readonly color: string; readonly dash: boolean; readonly evidence?: ReadonlyArray<{ readonly file: string; readonly line: number }> }) => void;
}

function createEdgeCollector(): EdgeCollector {
  const edges: DiagramEdge[] = [];
  const seen = new Set<string>();
  return {
    edges,
    push(spec) {
      if (spec.source === spec.target || edges.length >= 160) return;
      const key = `${spec.source}|${spec.target}|${spec.kind}`;
      if (seen.has(key)) return;
      seen.add(key);
      edges.push({
        id: `cls:${key}`, source: spec.source, target: spec.target, kind: spec.kind, weight: 1, count: 1,
        style: { color: spec.color, width: spec.kind === "uses" ? 1.5 : 2.2, dash: spec.dash, arrow: "triangle" },
        attrs: { is_violation: false, severity: null, reason: null, evidence: spec.evidence ?? [] }, underlying_edge_ids: [], diff_status: null,
      });
    },
  };
}

const EXEC_KINDS = new Set(["class", "service_object", "repository_object", "monolith", "module"]);

function primaryExecOf(syms: readonly CodeSymbolRecord[]): CodeSymbolRecord {
  return syms.find((s) => EXEC_KINDS.has(s.kind)) ?? syms.find((s) => s.exported) ?? syms[0]!;
}

function emitDirectTypeEdges(
  chosen: readonly CodeSymbolRecord[],
  idOf: ReadonlyMap<string, string>,
  bySimpleName: ReadonlyMap<string, string>,
  col: EdgeCollector
): Map<string, CodeSymbolRecord[]> {
  const byFile = new Map<string, CodeSymbolRecord[]>();
  for (const s of chosen) {
    const list = byFile.get(s.path) ?? [];
    list.push(s);
    byFile.set(s.path, list);
    const srcId = idOf.get(`${s.path}::${s.name}`)!;
    const symEv = [{ file: s.path, line: Math.max(1, s.start_line) }];
    if (s.extends_name) { const t = bySimpleName.get(baseTypeName(s.extends_name)); if (t) col.push({ source: srcId, target: t, kind: "extends", color: "#0969DA", dash: false, evidence: symEv }); }
    for (const impl of s.implements_names) { const t = bySimpleName.get(baseTypeName(impl)); if (t) col.push({ source: srcId, target: t, kind: "implements", color: "#1A7F37", dash: true, evidence: symEv }); }
    for (const m of s.members) {
      for (const r of (Array.isArray(m.refTypes) ? (m.refTypes as string[]) : [])) {
        const t = bySimpleName.get(baseTypeName(r));
        if (t) col.push({ source: srcId, target: t, kind: m.kind === "method" ? "uses" : "composes", color: m.kind === "method" ? "#6E7781" : "#8250DF", dash: m.kind === "method", evidence: symEv });
      }
    }
  }
  return byFile;
}

function wireSymbolAndPrismaEdges(params: {
  readonly chosen: readonly CodeSymbolRecord[];
  readonly idOf: ReadonlyMap<string, string>;
  readonly bySimpleName: ReadonlyMap<string, string>;
  readonly data: DiagramSnapshotData;
  readonly col: EdgeCollector;
}): DiagramNode[] {
  const { chosen, idOf, bySimpleName, data, col } = params;
  const byFile = emitDirectTypeEdges(chosen, idOf, bySimpleName, col);
  const dbModelMap = new Map(data.nodes.filter((n) => n.kind === "db_model").map((n) => [n.id, n]));
  const prismaNodes = new Map<string, DiagramNode>();

  for (const e of data.edges) {
    if (e.meta.factual_barrel_hop || e.type === "route_wraps") continue;
    const srcSyms = byFile.get(e.source_id);
    if (!srcSyms) continue;
    if (e.type === "db_access" && prismaNodes.size < 12) {
      const dbNode = dbModelMap.get(e.target_id);
      if (dbNode && !dbNode.label.endsWith(":client")) {
        const pid = `prisma:${dbNode.id}`;
        if (!prismaNodes.has(pid)) {
          prismaNodes.set(pid, { id: pid, kind: "class", label: dbNode.label, group: "ORM / Prisma Models", position: { x: 0, y: 0 }, size: 34, style: { fill: "#9A6700", stroke: "#1F2328", shape: "rectangle", dash: false, opacity: 1, badges: ["entity"] }, attrs: { stereotype: "entity", path: dbNode.id, layer: "data", members: [], methods: [] }, source_ids: [dbNode.id], diff_status: null });
        }
        col.push({ source: idOf.get(`${primaryExecOf(srcSyms).path}::${primaryExecOf(srcSyms).name}`)!, target: pid, kind: "queries", color: "#9A6700", dash: true, evidence: e.evidence });
      }
      continue;
    }
    const tgtSyms = byFile.get(e.target_id);
    if (!tgtSyms || e.source_id === e.target_id) continue;
    const kind = e.type === "extends" || e.type === "implements" ? e.type : "uses";
    col.push({ source: idOf.get(`${primaryExecOf(srcSyms).path}::${primaryExecOf(srcSyms).name}`)!, target: idOf.get(`${primaryExecOf(tgtSyms).path}::${primaryExecOf(tgtSyms).name}`)!, kind, color: kind === "uses" ? "#6E7781" : "#0969DA", dash: kind !== "extends", evidence: e.evidence });
  }
  return [...prismaNodes.values()];
}

function buildFallbackFileClassDiagram(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const linkEdges = data.edges.filter((e) => e.type === "extends" || e.type === "implements");
  const touched = new Set<string>();
  for (const e of linkEdges) { touched.add(e.source_id); touched.add(e.target_id); }
  const { nodes, edges, notes } = filterNodesAndEdges(data.nodes.filter((n) => touched.has(n.id)), linkEdges, { ...opts, detailLevel: "file", showTypeOnly: true });
  const scaled = scaleAndAggregateGraph(nodes, edges, { ...opts, detailLevel: "file" });
  const classNodes = scaled.dNodes.map((n) => ({ ...n, kind: "class" as const, style: { ...n.style, shape: "rectangle" as const }, attrs: { ...n.attrs, stereotype: "class", path: n.id, members: [], methods: [] } }));
  return { nodes: applyDeterministicLayout(classNodes, scaled.dEdges, "hierarchical"), edges: scaled.dEdges, groups: [], panels: [], unresolved: [], notes, layoutEngine: "dot", layoutDirection: "TB", totalNodes: classNodes.length, totalEdges: scaled.dEdges.length, estimatedReasons: [] };
}

export function buildRichClassDiagram(data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  const fileNodes = data.nodes.filter((n) => n.kind === "file" && (opts.showTests || (!n.is_test && !n.is_config)));
  const fileMap = new Map<string, GraphNodeRecord>(fileNodes.map((n) => [n.id, n]));
  const { chosen, totalPool } = pickConnectedClassSymbols(data, new Set(fileMap.keys()));
  if (chosen.length === 0) return buildFallbackFileClassDiagram(data, opts);

  const methodsByOwner = new Map<string, string[]>();
  for (const s of data.symbols) {
    if (s.kind === "method" && s.parent_symbol) { const k = `${s.path}::${s.parent_symbol}`; const l = methodsByOwner.get(k) ?? []; l.push(`${s.name}()`); methodsByOwner.set(k, l); }
  }
  const idOf = new Map<string, string>();
  const bySimpleName = new Map<string, string>();
  const symNodes: DiagramNode[] = chosen.map((s) => {
    const nid = `sym:${s.path}::${s.name}`;
    idOf.set(`${s.path}::${s.name}`, nid);
    if (!bySimpleName.has(s.name)) bySimpleName.set(s.name, nid);
    const file = fileMap.get(s.path);
    const layer = file?.layer ?? "unknown";
    const stereo = s.kind === "service_object" ? "service" : s.kind === "repository_object" ? "repository" : s.kind;
    const fill = s.kind === "class" || s.kind === "service_object" ? "#0969DA" : s.kind === "repository_object" ? "#0E7490" : s.kind === "interface" ? "#1A7F37" : s.kind === "enum" || s.kind === "monolith" ? "#9A6700" : (LAYER_PALETTE[layer] ?? "#6E7781");
    const { fields, methods } = formatTypedMembers(s, methodsByOwner.get(`${s.path}::${s.name}`) ?? []);
    return {
      id: nid, kind: "class", label: s.name, group: file?.folder || null, position: { x: 0, y: 0 }, size: 36,
      style: { fill, stroke: "#1F2328", shape: "rectangle", dash: s.kind === "interface" || s.kind === "type", opacity: 1, badges: [stereo] },
      attrs: { stereotype: stereo, path: s.path, layer, members: fields, methods, extends_name: s.extends_name, implements_names: s.implements_names },
      source_ids: [s.path], diff_status: null,
    };
  });

  const col = createEdgeCollector();
  const prismaEntityNodes = wireSymbolAndPrismaEdges({ chosen, idOf, bySimpleName, data, col });
  const existingNames = new Set([...chosen.map((s) => s.name.toLowerCase()), ...prismaEntityNodes.map((n) => n.label.toLowerCase())]);
  const schemaEnumNodes: DiagramNode[] = data.schemaEntities
    .filter((e) => e.kind.toLowerCase() === "enum" && !existingNames.has(e.name.toLowerCase()))
    .slice(0, 10)
    .map((e) => ({
      id: `enum:${e.id}`, kind: "class", label: e.name, group: "ORM / Schema Enums", position: { x: 0, y: 0 }, size: 30,
      style: { fill: "#FEF3C7", stroke: "#D97706", shape: "rectangle", dash: false, opacity: 1, badges: ["enum"] },
      attrs: { stereotype: "enum", path: e.source_path, layer: "shared", members: data.schemaFields.filter((f) => f.entity_id === e.id).map((f) => `+${f.name}`), methods: [] },
      source_ids: [e.id], diff_status: null,
    }));
  const allNodes = [...symNodes, ...prismaEntityNodes, ...schemaEnumNodes];
  const notes = totalPool > chosen.length ? [{ kind: "scope", text: `Showing top ${chosen.length} classes, services, interfaces & types out of ${totalPool} (+ ${prismaEntityNodes.length} ORM entities, ${schemaEnumNodes.length} enums).` }] : [];
  return {
    nodes: applyDeterministicLayout(allNodes, col.edges, "hierarchical"), edges: col.edges, groups: [], panels: [], unresolved: [], notes,
    layoutEngine: "dot", layoutDirection: "TB", totalNodes: Math.max(totalPool, allNodes.length), totalEdges: col.edges.length, estimatedReasons: [],
  };
}
