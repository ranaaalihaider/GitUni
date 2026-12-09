import crypto from "node:crypto";
import path from "node:path";
import type {
  EdgeEvidenceItem,
  GraphEdgeRecord,
  GraphExecutionZone,
  GraphUnresolvedRecord,
} from "@gituni/contracts";
import type { ParsedFileBundle } from "../parse/extract-file.ts";
import type { FileGraphMeta, RawRelationshipEdge, RawUnresolvedItem } from "./types.ts";

function featureBucketOf(filePath: string): string | null {
  const m = /(?:^|\/)(?:src\/)?features\/([^/]+)\//.exec(filePath);
  return m?.[1] ?? null;
}

function isServerSeed(b: ParsedFileBundle, meta: FileGraphMeta | undefined): boolean {
  if (b.directive === "use server" || b.role === "route_handler" || b.role === "middleware") return true;
  if (meta && meta.serverOnlyMarkers.length > 0) return true;
  return /(?:^|\/)(?:src\/)?app\//.test(b.file.path) && (b.role === "page" || b.role === "layout") && b.directive !== "use client";
}

function bfsPropagateBounded(
  seeds: Set<string>,
  adj: ReadonlyMap<string, ReadonlySet<string>>,
  stopBarrier: ReadonlySet<string>
): void {
  const queue = [...seeds];
  for (let head = 0; head < queue.length; head += 1) {
    for (const next of adj.get(queue[head]!) ?? []) {
      if (stopBarrier.has(next) || seeds.has(next)) continue;
      seeds.add(next);
      queue.push(next);
    }
  }
}

export function computeExecutionZones(bundles: readonly ParsedFileBundle[], fileMetaByPath: ReadonlyMap<string, FileGraphMeta>, rawEdges: readonly RawRelationshipEdge[]): ReadonlyMap<string, GraphExecutionZone> {
  const explicitClient = new Set<string>();
  const explicitServer = new Set<string>();
  const reachClient = new Set<string>();
  const reachServer = new Set<string>();
  const adj = new Map<string, Set<string>>();

  for (const b of bundles) {
    adj.set(b.file.path, new Set());
    if (b.directive === "use client") {
      explicitClient.add(b.file.path);
      reachClient.add(b.file.path);
    } else if (isServerSeed(b, fileMetaByPath.get(b.file.path))) {
      if (b.directive === "use server" || b.role === "route_handler" || b.role === "middleware") {
        explicitServer.add(b.file.path);
      }
      reachServer.add(b.file.path);
    }
  }

  const skipTypes = new Set(["external_use", "db_access", "api_call", "server_action_call", "route_wraps"]);
  for (const e of rawEdges) if (!e.isTypeOnly && !skipTypes.has(e.type)) adj.get(e.sourceId)?.add(e.targetId);

  // Stop server propagation at "use client" boundaries, and stop client propagation at "use server"/API route boundaries
  bfsPropagateBounded(reachClient, adj, explicitServer);
  bfsPropagateBounded(reachServer, adj, explicitClient);

  return new Map(bundles.map((b) => {
    if (explicitClient.has(b.file.path)) return [b.file.path, "client"] as const;
    if (explicitServer.has(b.file.path)) return [b.file.path, "server"] as const;
    const c = reachClient.has(b.file.path);
    const s = reachServer.has(b.file.path);
    return [b.file.path, c && s ? "shared" : c ? "client" : s ? "server" : "unknown"] as const;
  }));
}

function toMergedRecord(mergeKey: string, entry: { readonly sample: RawRelationshipEdge; readonly weight: number; readonly evidence: readonly EdgeEvidenceItem[]; readonly meta: Readonly<Record<string, unknown>> }, zones: ReadonlyMap<string, GraphExecutionZone>): GraphEdgeRecord {
  const s = entry.sample;
  const srcFeat = featureBucketOf(s.sourceId);
  const tgtFeat = featureBucketOf(s.targetId);
  const srcZone = zones.get(s.sourceId) ?? "unknown";
  const tgtZone = zones.get(s.targetId) ?? "unknown";
  return {
    id: crypto.createHash("sha256").update(mergeKey).digest("hex").slice(0, 16),
    source_id: s.sourceId, target_id: s.targetId, type: s.type, weight: entry.weight,
    is_type_only: s.isTypeOnly, is_dynamic: s.isDynamic, via_barrel: s.viaBarrel,
    crosses_folder: path.posix.dirname(s.sourceId) !== path.posix.dirname(s.targetId),
    crosses_feature: Boolean(srcFeat && tgtFeat && srcFeat !== tgtFeat),
    crosses_server_client: s.type === "server_action_call" || (srcZone === "client" && tgtZone === "server") || (srcZone === "server" && tgtZone === "client"),
    is_violation: false, violation_type: null, severity: null, violation_reason: null, is_estimated: Boolean(s.isEstimated),
    evidence: [...entry.evidence].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line).slice(0, 20),
    meta: entry.meta,
  };
}

export function mergeAndEnrichEdges(rawEdges: readonly RawRelationshipEdge[], zones: ReadonlyMap<string, GraphExecutionZone>): readonly GraphEdgeRecord[] {
  const grouped = new Map<string, { readonly sample: RawRelationshipEdge; weight: number; evidence: EdgeEvidenceItem[]; meta: Record<string, unknown> }>();
  for (const e of rawEdges) {
    const mk = `${e.sourceId}|${e.targetId}|${e.type}|${e.isTypeOnly}|${e.isDynamic}|${e.viaBarrel}`;
    const existing = grouped.get(mk);
    if (existing) { existing.weight += 1; existing.evidence.push(e.evidence); if (e.meta) Object.assign(existing.meta, e.meta); }
    else grouped.set(mk, { sample: e, weight: 1, evidence: [e.evidence], meta: { ...(e.meta ?? {}) } });
  }
  return [...grouped.entries()].map(([mk, entry]) => toMergedRecord(mk, entry, zones)).sort((a, b) => a.id.localeCompare(b.id));
}

export function normalizeUnresolved(items: readonly RawUnresolvedItem[]): readonly GraphUnresolvedRecord[] {
  const seen = new Map<string, GraphUnresolvedRecord>();
  for (const u of items) {
    const key = `${u.sourceId}|${u.kind}|${u.file}|${u.line}|${u.expressionText.slice(0, 120)}`;
    const id = crypto.createHash("sha256").update(key).digest("hex").slice(0, 16);
    if (!seen.has(id)) {
      seen.set(id, {
        id,
        source_id: u.sourceId,
        kind: u.kind,
        expression_text: u.expressionText.slice(0, 120),
        reason: u.reason,
        file: u.file,
        line: u.line,
      });
    }
  }
  return [...seen.values()].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.id.localeCompare(b.id));
}
