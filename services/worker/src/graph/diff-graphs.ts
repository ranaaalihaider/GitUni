import crypto from "node:crypto";
import type { GraphCycleRecord, GraphDiffPayload, GraphEdgeRecord, GraphNodeRecord } from "@gituni/contracts";

export interface DiffSnapshotInput {
  readonly repositoryId: string;
  readonly schemaVersion: string;
  readonly extractorVersion: string;
  readonly configHash: string;
  readonly nodes: readonly GraphNodeRecord[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly cycles: readonly GraphCycleRecord[];
  readonly repoVector: Readonly<Record<string, number>>;
}

function checkCompatibility(base: DiffSnapshotInput, head: DiffSnapshotInput): string | null {
  if (base.repositoryId !== head.repositoryId) return "REPOSITORY_MISMATCH";
  if (base.schemaVersion !== head.schemaVersion) return "SCHEMA_VERSION_DIFFERS";
  if (base.extractorVersion !== head.extractorVersion) return "EXTRACTOR_VERSION_DIFFERS";
  if (base.configHash !== head.configHash) return "CONFIG_DIFFERS";
  return null;
}

function edgeMergeKey(e: GraphEdgeRecord): string {
  return `${e.source_id}|${e.target_id}|${e.type}|${e.is_type_only}|${e.is_dynamic}|${e.via_barrel}`;
}

function diffNodes(base: readonly GraphNodeRecord[], head: readonly GraphNodeRecord[]) {
  const bMap = new Map(base.filter((n) => n.kind === "file").map((n) => [n.id, n]));
  const hMap = new Map(head.filter((n) => n.kind === "file").map((n) => [n.id, n]));
  const nodesAdded = [...hMap.keys()].filter((id) => !bMap.has(id)).sort();
  const nodesRemoved = [...bMap.keys()].filter((id) => !hMap.has(id)).sort();
  const nodesModified = [...hMap.entries()]
    .filter(([id, hn]) => {
      const bn = bMap.get(id);
      return bn && (bn.loc !== hn.loc || bn.layer !== hn.layer || bn.role !== hn.role || bn.violation_count !== hn.violation_count || bn.in_cycle !== hn.in_cycle);
    })
    .map(([id]) => id)
    .sort();
  return { nodesAdded, nodesRemoved, nodesModified };
}

function diffEdges(base: readonly GraphEdgeRecord[], head: readonly GraphEdgeRecord[]) {
  const bMap = new Map(base.map((e) => [edgeMergeKey(e), e]));
  const hMap = new Map(head.map((e) => [edgeMergeKey(e), e]));
  const edgesAdded: string[] = [];
  const edgesRemoved: string[] = [];
  const edgesModified: string[] = [];
  let violationsNew = 0;
  let violationsResolved = 0;

  for (const [mk, he] of hMap.entries()) {
    const be = bMap.get(mk);
    if (!be) { edgesAdded.push(he.id); if (he.is_violation) violationsNew += 1; continue; }
    if (he.weight !== be.weight || he.is_violation !== be.is_violation || he.severity !== be.severity) edgesModified.push(he.id);
    if (he.is_violation && !be.is_violation) violationsNew += 1;
    if (!he.is_violation && be.is_violation) violationsResolved += 1;
  }
  for (const [mk, be] of bMap.entries()) {
    if (!hMap.has(mk)) { edgesRemoved.push(be.id); if (be.is_violation) violationsResolved += 1; }
  }
  return { edgesAdded: edgesAdded.sort(), edgesRemoved: edgesRemoved.sort(), edgesModified: edgesModified.sort(), violationsNew, violationsResolved };
}

export function computeGraphDiff(base: DiffSnapshotInput, head: DiffSnapshotInput): { readonly diff: GraphDiffPayload; readonly diffHash: string } {
  const incompat = checkCompatibility(base, head);
  if (incompat) {
    const empty: GraphDiffPayload = { compatible: false, incompatibleReason: incompat, nodesAdded: [], nodesRemoved: [], nodesModified: [], edgesAdded: [], edgesRemoved: [], edgesModified: [], violationsNew: 0, violationsResolved: 0, cyclesNew: 0, cyclesBroken: 0, metricDeltas: {} };
    return { diff: empty, diffHash: crypto.createHash("sha256").update(JSON.stringify(empty)).digest("hex") };
  }
  const nDiff = diffNodes(base.nodes, head.nodes);
  const eDiff = diffEdges(base.edges, head.edges);
  const baseSets = base.cycles.map((c) => new Set(c.node_ids));
  const headSets = head.cycles.map((c) => new Set(c.node_ids));
  const cyclesNew = headSets.filter((hs) => !baseSets.some((bs) => [...hs].some((n) => bs.has(n)))).length;
  const cyclesBroken = baseSets.filter((bs) => !headSets.some((hs) => [...bs].some((n) => hs.has(n)))).length;
  const keys = ["file_count", "dependency_edge_count", "violation_total", "weighted_violation_ratio", "cycle_count", "largest_cycle_size", "avg_cc", "avg_mi", "duplication_ratio_repo", "unknown_layer_ratio", "god_module_count"];
  const metricDeltas = Object.fromEntries(keys.map((k) => [k, Number(((head.repoVector[k] ?? 0) - (base.repoVector[k] ?? 0)).toFixed(6))]));

  const diff: GraphDiffPayload = { compatible: true, incompatibleReason: null, ...nDiff, ...eDiff, cyclesNew, cyclesBroken, metricDeltas };
  return { diff, diffHash: crypto.createHash("sha256").update(JSON.stringify(diff)).digest("hex") };
}
