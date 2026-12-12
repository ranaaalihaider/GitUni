import type { GraphCycleRecord, GraphDiffPayload, GraphEdgeRecord, GraphNodeRecord } from "@gituni/contracts";

export interface LoadedGraphBundle {
  readonly graphSnapshotId: string;
  readonly repositoryId: string;
  readonly schemaVersion: string;
  readonly extractorVersion: string;
  readonly configHash: string;
  readonly nodes: readonly GraphNodeRecord[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly cycles: readonly GraphCycleRecord[];
  readonly repoVector: Readonly<Record<string, number>>;
}

function incompatibility(base: LoadedGraphBundle, head: LoadedGraphBundle): string | null {
  if (base.repositoryId !== head.repositoryId) return "REPOSITORY_MISMATCH";
  if (base.schemaVersion !== head.schemaVersion) return "SCHEMA_VERSION_DIFFERS";
  if (base.extractorVersion !== head.extractorVersion) return "EXTRACTOR_VERSION_DIFFERS";
  if (base.configHash !== head.configHash) return "CONFIG_DIFFERS";
  return null;
}

function diffNodes(base: LoadedGraphBundle, head: LoadedGraphBundle) {
  const bNodes = new Map(base.nodes.filter((n) => n.kind === "file").map((n) => [n.id, n]));
  const hNodes = new Map(head.nodes.filter((n) => n.kind === "file").map((n) => [n.id, n]));
  const nodesAdded = [...hNodes.keys()].filter((id) => !bNodes.has(id)).sort();
  const nodesRemoved = [...bNodes.keys()].filter((id) => !hNodes.has(id)).sort();
  const nodesModified = [...hNodes.entries()].filter(([id, hn]) => {
    const bn = bNodes.get(id);
    return bn && (bn.loc !== hn.loc || bn.layer !== hn.layer || bn.violation_count !== hn.violation_count || bn.in_cycle !== hn.in_cycle);
  }).map(([id]) => id).sort();
  return { nodesAdded, nodesRemoved, nodesModified };
}

function diffEdges(base: LoadedGraphBundle, head: LoadedGraphBundle) {
  const mk = (e: GraphEdgeRecord) => `${e.source_id}|${e.target_id}|${e.type}|${e.is_type_only}|${e.is_dynamic}|${e.via_barrel}`;
  const bEdges = new Map(base.edges.map((e) => [mk(e), e]));
  const hEdges = new Map(head.edges.map((e) => [mk(e), e]));
  const edgesAdded = [...hEdges.entries()].filter(([k]) => !bEdges.has(k)).map(([, e]) => e.id).sort();
  const edgesRemoved = [...bEdges.entries()].filter(([k]) => !hEdges.has(k)).map(([, e]) => e.id).sort();
  const edgesModified = [...hEdges.entries()].filter(([k, he]) => {
    const be = bEdges.get(k);
    return be && (be.weight !== he.weight || be.is_violation !== he.is_violation || be.severity !== he.severity);
  }).map(([, e]) => e.id).sort();
  const violationsNew = [...hEdges.entries()].filter(([k, he]) => he.is_violation && !bEdges.get(k)?.is_violation).length;
  const violationsResolved = [...bEdges.entries()].filter(([k, be]) => be.is_violation && !hEdges.get(k)?.is_violation).length;
  return { edgesAdded, edgesRemoved, edgesModified, violationsNew, violationsResolved };
}

function metricDeltas(base: LoadedGraphBundle, head: LoadedGraphBundle): Record<string, number> {
  const deltaKeys = ["file_count", "dependency_edge_count", "violation_total", "cycle_count", "avg_cc", "avg_mi", "unknown_layer_ratio"];
  return Object.fromEntries(deltaKeys.map((k) => [k, Number(((head.repoVector[k] ?? 0) - (base.repoVector[k] ?? 0)).toFixed(6))]));
}

export function buildDiff(base: LoadedGraphBundle, head: LoadedGraphBundle): GraphDiffPayload {
  const incompat = incompatibility(base, head);
  if (incompat) {
    return { compatible: false, incompatibleReason: incompat, nodesAdded: [], nodesRemoved: [], nodesModified: [], edgesAdded: [], edgesRemoved: [], edgesModified: [], violationsNew: 0, violationsResolved: 0, cyclesNew: 0, cyclesBroken: 0, metricDeltas: {} };
  }
  return {
    compatible: true,
    incompatibleReason: null,
    ...diffNodes(base, head),
    ...diffEdges(base, head),
    cyclesNew: Math.max(0, head.cycles.length - base.cycles.length),
    cyclesBroken: Math.max(0, base.cycles.length - head.cycles.length),
    metricDeltas: metricDeltas(base, head),
  };
}
