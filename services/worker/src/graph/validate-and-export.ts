import crypto from "node:crypto";
import zlib from "node:zlib";
import type {
  GraphCycleRecord,
  GraphEdgeRecord,
  GraphNodeRecord,
  GraphUnresolvedRecord,
} from "@gituni/contracts";
import { LAYER_ORDER, NODE_FEATURE_NAMES } from "./features-89.ts";
import { REPO_VECTOR_NAMES } from "./repo-vector-and-findings.ts";

const VALID_LAYERS = new Set<string>(LAYER_ORDER);
const SEV_WEIGHTS: Readonly<Record<string, number>> = { critical: 10, high: 5, medium: 2, low: 1, info: 0 };

export class GraphIntegrityError extends Error {
  readonly code = "GRAPH_INVALID";
  readonly isRetriable = false;
  constructor(message: string) {
    super(message);
  }
}

function validateNodes(nodes: readonly GraphNodeRecord[]): Set<string> {
  const nodeIds = new Set<string>();
  for (const n of nodes) {
    if (nodeIds.has(n.id)) throw new GraphIntegrityError(`Duplicate node id: ${n.id}`);
    nodeIds.add(n.id);
    if (!VALID_LAYERS.has(n.layer)) throw new GraphIntegrityError(`Invalid layer '${n.layer}' on ${n.id}`);
    if (n.kind !== "file") continue;
    for (const fname of NODE_FEATURE_NAMES) {
      const raw = n.features_raw[fname];
      const norm = n.features_norm[fname];
      if (raw !== null && raw !== undefined && !Number.isFinite(raw)) throw new GraphIntegrityError(`Non-finite raw feature ${fname} on ${n.id}`);
      if (typeof norm !== "number" || !Number.isFinite(norm)) throw new GraphIntegrityError(`Non-finite norm feature ${fname} on ${n.id}`);
    }
  }
  return nodeIds;
}

export function validateGraphIntegrity(params: { readonly nodes: readonly GraphNodeRecord[]; readonly edges: readonly GraphEdgeRecord[]; readonly repoVector: Readonly<Record<string, number>> }): void {
  const nodeIds = validateNodes(params.nodes);
  const mergeKeys = new Set<string>();
  for (const e of params.edges) {
    if (!nodeIds.has(e.source_id) || !nodeIds.has(e.target_id)) throw new GraphIntegrityError(`Dangling edge endpoint on ${e.id}`);
    if (!Number.isInteger(e.weight) || e.weight < 1) throw new GraphIntegrityError(`Invalid edge weight on ${e.id}`);
    const mk = `${e.source_id}|${e.target_id}|${e.type}|${e.is_type_only}|${e.is_dynamic}|${e.via_barrel}`;
    if (mergeKeys.has(mk)) throw new GraphIntegrityError(`Duplicate edge merge key: ${mk}`);
    mergeKeys.add(mk);
    if (e.is_violation && (!e.severity || !e.violation_reason)) throw new GraphIntegrityError(`Violation edge ${e.id} missing severity or reason`);
  }
  for (const rvName of REPO_VECTOR_NAMES) {
    const val = params.repoVector[rvName];
    if (typeof val !== "number" || !Number.isFinite(val)) throw new GraphIntegrityError(`Invalid repo_vector feature ${rvName}`);
  }
}

function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`).join(",")}}`;
}

export function computeCanonicalGraphHash(params: {
  readonly nodes: readonly GraphNodeRecord[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly unresolved: readonly GraphUnresolvedRecord[];
  readonly cycles: readonly GraphCycleRecord[];
  readonly repoVector: Readonly<Record<string, number>>;
}): string {
  const payload = {
    nodes: [...params.nodes].sort((a, b) => a.id.localeCompare(b.id)),
    edges: [...params.edges].sort((a, b) => a.id.localeCompare(b.id)),
    unresolved: [...params.unresolved].sort((a, b) => a.id.localeCompare(b.id)),
    cycles: [...params.cycles].sort((a, b) => a.cycle_id - b.cycle_id),
    repo_vector: params.repoVector,
  };
  return crypto.createHash("sha256").update(canonicalStringify(payload)).digest("hex");
}

function buildEdgeTensors(edges: readonly GraphEdgeRecord[], nodeIndex: ReadonlyMap<string, number>) {
  const edgeIndexByType: Record<string, [number[], number[]]> = {};
  const edgeAttrByType: Record<string, number[][]> = {};
  for (const e of edges) {
    if (e.meta.factual_barrel_hop) continue;
    const srcIdx = nodeIndex.get(e.source_id);
    const tgtIdx = nodeIndex.get(e.target_id);
    if (srcIdx === undefined || tgtIdx === undefined) continue;
    if (!edgeIndexByType[e.type]) { edgeIndexByType[e.type] = [[], []]; edgeAttrByType[e.type] = []; }
    edgeIndexByType[e.type]![0].push(srcIdx);
    edgeIndexByType[e.type]![1].push(tgtIdx);
    edgeAttrByType[e.type]!.push([
      Number(Math.log1p(e.weight).toFixed(6)), Number(e.is_type_only), Number(e.is_dynamic), Number(e.via_barrel),
      Number(e.crosses_folder), Number(e.crosses_feature), Number(e.crosses_server_client), Number(e.is_violation),
      e.severity ? (SEV_WEIGHTS[e.severity] ?? 0) : 0,
    ]);
  }
  return { edgeIndexByType, edgeAttrByType };
}

export function buildGnnExportBundle(params: {
  readonly nodes: readonly GraphNodeRecord[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly repoVector: Readonly<Record<string, number>>;
  readonly graphHash: string;
  readonly meta: { readonly extractorVersion: string; readonly configHash: string; readonly tooSmall: boolean };
}): { readonly payload: Readonly<Record<string, unknown>>; readonly gzip: Buffer; readonly sha256: string } {
  const fileNodes = [...params.nodes].filter((n) => n.kind === "file").sort((a, b) => a.id.localeCompare(b.id));
  const nodeIndex = new Map(fileNodes.map((n, i) => [n.id, i]));
  const { edgeIndexByType, edgeAttrByType } = buildEdgeTensors(params.edges, nodeIndex);
  const payload = {
    schema_version: "1.0.0",
    node_ids: fileNodes.map((n) => n.id),
    feature_names: [...NODE_FEATURE_NAMES],
    x_raw: fileNodes.map((n) => NODE_FEATURE_NAMES.map((k) => n.features_raw[k] ?? 0)),
    x_norm: fileNodes.map((n) => NODE_FEATURE_NAMES.map((k) => n.features_norm[k] ?? 0)),
    edge_index_by_type: edgeIndexByType,
    edge_attr_by_type: edgeAttrByType,
    repo_vector_names: [...REPO_VECTOR_NAMES],
    repo_vector: REPO_VECTOR_NAMES.map((k) => params.repoVector[k] ?? 0),
    meta: { graph_hash: params.graphHash, schema_version: "1.0.0", extractor_version: params.meta.extractorVersion, config_hash: params.meta.configHash, too_small: params.meta.tooSmall },
  };
  const gzip = zlib.gzipSync(Buffer.from(JSON.stringify(payload), "utf8"), { level: 6, mtime: 0 } as zlib.ZlibOptions);
  return { payload, gzip, sha256: crypto.createHash("sha256").update(gzip).digest("hex") };
}
