import type { DiagramDefinitionV1 } from "@gituni/contracts";
import type { DiagramSnapshotData } from "./types";

export class DiagramVerificationError extends Error {
  readonly code = "DIAGRAM_EVIDENCE_INVALID";
  constructor(message: string) {
    super(message);
  }
}

/**
 * Post-generation zero-hallucination evidence verifier (P1-M5-F39, DR-D1).
 * Asserts 100% of nodes trace to stored snapshot nodes/folders/schema entities,
 * 100% of dependency edges trace to stored snapshot edges with matching summed weights,
 * and zero unresolved items are promoted into verified edges.
 */
function verifyNodes(def: DiagramDefinitionV1, validSourceIds: ReadonlySet<string>): Set<string> {
  const nodeIds = new Set<string>();
  for (const n of def.nodes) {
    if (nodeIds.has(n.id)) throw new DiagramVerificationError(`Duplicate diagram node id: ${n.id}`);
    nodeIds.add(n.id);
    if (!Number.isFinite(n.position.x) || !Number.isFinite(n.position.y)) throw new DiagramVerificationError(`Non-finite layout coordinates on node ${n.id}`);
    if (n.source_ids.length === 0) throw new DiagramVerificationError(`Node ${n.id} has empty source_ids`);
    for (const sid of n.source_ids) if (!validSourceIds.has(sid)) throw new DiagramVerificationError(`Node ${n.id} references unknown snapshot source '${sid}'`);
  }
  return nodeIds;
}

function verifyEdges(def: DiagramDefinitionV1, nodeIds: ReadonlySet<string>, validEdgeWeights: ReadonlyMap<string, number>, unresolvedIds: ReadonlySet<string>): void {
  for (const e of def.edges) {
    if (!nodeIds.has(e.source) || !nodeIds.has(e.target)) throw new DiagramVerificationError(`Edge ${e.id} references missing diagram node endpoint`);
    if (unresolvedIds.has(e.id)) throw new DiagramVerificationError(`Unresolved candidate ${e.id} promoted to verified edge`);
    if (e.underlying_edge_ids.length === 0) continue;
    let sum = 0;
    for (const uid of e.underlying_edge_ids) {
      const w = validEdgeWeights.get(uid);
      if (w === undefined) throw new DiagramVerificationError(`Edge ${e.id} references unknown snapshot edge '${uid}'`);
      sum += w;
    }
    if (e.weight !== sum) throw new DiagramVerificationError(`Aggregated weight mismatch on ${e.id}: ${e.weight} !== ${sum}`);
  }
}

export function verifyDiagramDefinition(def: DiagramDefinitionV1, headData: DiagramSnapshotData, baseData?: DiagramSnapshotData | null): void {
  if (def.status !== "available") return;
  const validSourceIds = new Set<string>([
    ...headData.nodes.map((n) => n.id), ...headData.folders.map((f) => f.path), ...headData.schemaEntities.map((e) => e.id),
    ...(baseData ? [...baseData.nodes.map((n) => n.id), ...baseData.folders.map((f) => f.path), ...baseData.schemaEntities.map((e) => e.id)] : []),
  ]);
  const validEdgeWeights = new Map<string, number>();
  for (const e of headData.edges) validEdgeWeights.set(e.id, e.weight);
  if (baseData) for (const e of baseData.edges) if (!validEdgeWeights.has(e.id)) validEdgeWeights.set(e.id, e.weight);

  const nodeIds = verifyNodes(def, validSourceIds);
  verifyEdges(def, nodeIds, validEdgeWeights, new Set(headData.unresolved.map((u) => u.id)));
  if (def.stats.shown_nodes !== def.nodes.length || def.stats.shown_edges !== def.edges.length) {
    throw new DiagramVerificationError("Diagram stats do not match rendered node/edge counts");
  }
}
