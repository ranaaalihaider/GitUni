import "server-only";
import type {
  CodeSymbolRecord,
  DiagramDefinitionV1,
  FileMetricRecord,
  FindingRecord,
  GraphCycleRecord,
  GraphEdgeRecord,
  GraphFolderRecord,
  GraphNodeRecord,
  GraphSnapshotRecord,
  GraphUnresolvedRecord,
  QualityBadgeSummary,
  QualityScorecard,
  RepoMetricsSummary,
} from "@gituni/contracts";
import type { DiagramAvailability } from "@/lib/diagrams/availability";
import type { DiagramSnapshotData } from "@/lib/diagrams/types";
import type { GitDiagramEdgeMeta } from "@/lib/diagrams/gitdiagram-engine";

export interface PublicRepoMeta {
  readonly owner: string;
  readonly name: string;
  readonly fullName: string;
  readonly description: string | null;
  readonly defaultBranch: string;
  readonly commitSha: string;
  readonly commitMessage: string | null;
  readonly htmlUrl: string;
  readonly primaryLanguage: string | null;
  readonly stars: number;
}

export interface PublicCachedGitDiagram {
  readonly mermaidCode: string;
  readonly explanation: string;
  readonly nodePaths: Readonly<Record<string, string>>;
  readonly edgeEvidence: readonly GitDiagramEdgeMeta[];
  readonly model: string;
}

export interface PublicCachedAiSummary {
  readonly aiSummary: string;
  readonly aiModel: string;
  readonly generatedAt: string;
}

export interface PublicAnalysisEntry {
  readonly id: string;
  readonly cacheKey: string;
  readonly createdAtMs: number;
  readonly analyzedAt: string;
  readonly meta: PublicRepoMeta;
  readonly analyzedFileCount: number;
  readonly skippedFileCount: number;
  readonly parseFailureCount: number;
  readonly tooSmall: boolean;
  readonly repoMetrics: RepoMetricsSummary;
  readonly files: readonly FileMetricRecord[];
  readonly symbols: readonly CodeSymbolRecord[];
  readonly findings: readonly FindingRecord[];
  readonly graphSnapshot: GraphSnapshotRecord;
  readonly nodes: readonly GraphNodeRecord[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly folders: readonly GraphFolderRecord[];
  readonly unresolved: readonly GraphUnresolvedRecord[];
  readonly cycles: readonly GraphCycleRecord[];
  readonly diagramData: DiagramSnapshotData;
  readonly availabilities: readonly DiagramAvailability[];
  readonly scorecard: QualityScorecard;
  readonly qualityBadge: QualityBadgeSummary;
  readonly allowedEvidencePaths: ReadonlySet<string>;
  readonly diagramsByKey: Map<string, { readonly id: string; readonly definition: DiagramDefinitionV1 }>;
  gitDiagram?: PublicCachedGitDiagram;
  aiSummary?: PublicCachedAiSummary;
}

interface EphemeralStore {
  readonly byId: Map<string, PublicAnalysisEntry>;
  readonly idByRepoKey: Map<string, string>;
  readonly diagramById: Map<string, { readonly diagramType: string; readonly definition: DiagramDefinitionV1; readonly expiresAtMs: number }>;
  readonly rateHits: Map<string, number[]>;
}

const TTL_MS = 30 * 60 * 1000;
const MAX_ENTRIES = 15;

const GLOBAL_STORE_KEY = "__gituniPublicEphemeralStore";

function getStore(): EphemeralStore {
  const g = globalThis as unknown as Record<string, EphemeralStore | undefined>;
  if (!g[GLOBAL_STORE_KEY]) {
    g[GLOBAL_STORE_KEY] = {
      byId: new Map(),
      idByRepoKey: new Map(),
      diagramById: new Map(),
      rateHits: new Map(),
    };
  }
  return g[GLOBAL_STORE_KEY]!;
}

function pruneExpired(store: EphemeralStore): void {
  const now = Date.now();
  for (const [id, entry] of store.byId.entries()) {
    if (now - entry.createdAtMs > TTL_MS) {
      store.byId.delete(id);
      if (store.idByRepoKey.get(entry.cacheKey) === id) store.idByRepoKey.delete(entry.cacheKey);
    }
  }
  for (const [did, d] of store.diagramById.entries()) {
    if (now > d.expiresAtMs) store.diagramById.delete(did);
  }
  while (store.byId.size > MAX_ENTRIES) {
    const oldest = store.byId.keys().next().value;
    if (!oldest) break;
    const removed = store.byId.get(oldest);
    store.byId.delete(oldest);
    if (removed && store.idByRepoKey.get(removed.cacheKey) === oldest) store.idByRepoKey.delete(removed.cacheKey);
  }
}

export function isPublicSnapshotId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith("pub_");
}

export function isPublicDiagramId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith("pubdiag_");
}

export function putPublicAnalysis(entry: PublicAnalysisEntry): void {
  const store = getStore();
  pruneExpired(store);
  store.byId.set(entry.id, entry);
  store.idByRepoKey.set(entry.cacheKey, entry.id);
}

export function getPublicAnalysis(id: string): PublicAnalysisEntry | null {
  const store = getStore();
  pruneExpired(store);
  return store.byId.get(id) ?? null;
}

export function findPublicAnalysisByRepoKey(repoKey: string): PublicAnalysisEntry | null {
  const store = getStore();
  pruneExpired(store);
  const id = store.idByRepoKey.get(repoKey);
  return id ? (store.byId.get(id) ?? null) : null;
}

export function putPublicDiagram(id: string, diagramType: string, definition: DiagramDefinitionV1): void {
  const store = getStore();
  store.diagramById.set(id, { diagramType, definition, expiresAtMs: Date.now() + TTL_MS });
}

export function getPublicDiagram(id: string): { readonly diagramType: string; readonly definition: DiagramDefinitionV1 } | null {
  const store = getStore();
  pruneExpired(store);
  const hit = store.diagramById.get(id);
  return hit ? { diagramType: hit.diagramType, definition: hit.definition } : null;
}

export function checkPublicAnalyzeRateLimit(ipKey: string, maxPerWindow = 10, windowMs = 10 * 60 * 1000): boolean {
  const store = getStore();
  const now = Date.now();
  const prev = (store.rateHits.get(ipKey) ?? []).filter((ts) => now - ts < windowMs);
  if (prev.length >= maxPerWindow) {
    store.rateHits.set(ipKey, prev);
    return false;
  }
  prev.push(now);
  store.rateHits.set(ipKey, prev);
  return true;
}

export function toClientPublicAnalysisPayload(entry: PublicAnalysisEntry) {
  return {
    id: entry.id,
    analyzedAt: entry.analyzedAt,
    meta: entry.meta,
    analyzedFileCount: entry.analyzedFileCount,
    skippedFileCount: entry.skippedFileCount,
    parseFailureCount: entry.parseFailureCount,
    tooSmall: entry.tooSmall,
    repoMetrics: entry.repoMetrics,
    files: entry.files,
    symbols: entry.symbols,
    findings: entry.findings,
    graphSnapshot: entry.graphSnapshot,
    nodes: entry.nodes,
    edges: entry.edges,
    unresolved: entry.unresolved,
    cycles: entry.cycles,
    availabilities: entry.availabilities,
    qualityBadge: entry.qualityBadge,
  };
}
