import type { DiagramEdge, GraphEdgeRecord, GraphEdgeType, GraphNodeRecord } from "@gituni/contracts";
import type { GitDiagramEdgeMeta } from "@/lib/diagrams/gitdiagram-engine";

function fallbackFileEvidence(
  sourceId: string,
  targetId: string,
  nodeMap: ReadonlyMap<string, GraphNodeRecord>,
): Array<{ readonly file: string; readonly line: number }> {
  const out: Array<{ readonly file: string; readonly line: number }> = [];
  const tryAdd = (id: string) => {
    const clean = id.replace(/^(?:route|folder|class|entity):/, "");
    const n = nodeMap.get(id) ?? nodeMap.get(clean);
    if (n?.kind === "file" && n.path) out.push({ file: n.path, line: 1 });
    else if (/\.[a-z0-9]+$/i.test(clean) && !clean.startsWith("pkg:") && !clean.startsWith("db:")) out.push({ file: clean, line: 1 });
  };
  tryAdd(sourceId);
  if (out.length === 0) tryAdd(targetId);
  return out;
}

export function resolveInspectedDiagramEdge(
  clicked: DiagramEdge | null,
  graphEdges: readonly GraphEdgeRecord[],
  graphNodes: readonly GraphNodeRecord[],
): GraphEdgeRecord | null {
  if (!clicked) return null;
  const edgeMap = new Map(graphEdges.map((e) => [e.id, e]));
  const nodeMap = new Map(graphNodes.map((n) => [n.id, n]));
  const matched = clicked.underlying_edge_ids.map((id) => edgeMap.get(id)).filter((e): e is GraphEdgeRecord => Boolean(e));
  if (matched.length === 1) {
    const m = matched[0]!;
    return m.evidence.length > 0 ? m : { ...m, evidence: fallbackFileEvidence(m.source_id, m.target_id, nodeMap) };
  }
  if (matched.length > 1) {
    const violEdge = matched.find(m => m.is_violation && !m.is_estimated) ?? matched.find(m => m.is_violation) ?? matched[0]!;
    const mergedEv = matched.flatMap((m) => m.evidence).slice(0, 30);
    return {
      ...violEdge,
      source_id: clicked.source,
      target_id: clicked.target,
      weight: clicked.weight,
      evidence: mergedEv.length > 0 ? mergedEv : fallbackFileEvidence(clicked.source, clicked.target, nodeMap),
    };
  }
  const attrEv = Array.isArray(clicked.attrs.evidence) ? (clicked.attrs.evidence as Array<{ readonly file: string; readonly line: number }>) : [];
  const ev = attrEv.length > 0 ? attrEv : fallbackFileEvidence(clicked.source, clicked.target, nodeMap);
  return {
    id: clicked.id, source_id: clicked.source, target_id: clicked.target, type: (clicked.kind as GraphEdgeType) || "imports_runtime",
    weight: clicked.weight, is_type_only: false, is_dynamic: false, via_barrel: false, crosses_folder: true, crosses_feature: false,
    crosses_server_client: false, is_violation: clicked.attrs.is_violation, violation_type: clicked.attrs.is_violation ? clicked.kind : null,
    severity: clicked.attrs.severity, violation_reason: clicked.attrs.reason, is_estimated: Boolean(clicked.attrs.is_estimated), evidence: ev, meta: {},
  };
}

export function gitDiagramEdgeToRecord(edge: GitDiagramEdgeMeta): GraphEdgeRecord {
  return {
    id: edge.id,
    source_id: edge.sourceLabel,
    target_id: edge.targetLabel,
    type: (edge.kind as GraphEdgeType) || "imports_runtime",
    weight: Math.max(1, edge.evidence.length),
    is_type_only: false,
    is_dynamic: false,
    via_barrel: false,
    crosses_folder: true,
    crosses_feature: false,
    crosses_server_client: false,
    is_violation: edge.isViolation,
    violation_type: edge.violationType,
    severity: edge.severity,
    violation_reason: edge.reason,
    is_estimated: Boolean(edge.estimated),
    evidence: [...edge.evidence],
    meta: {},
  };
}
