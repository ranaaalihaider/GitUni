import "server-only";
import { signGuestDiagram, signGuestScore } from "./guest-token";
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

/**
 * DEPLOYMENT SCOPE (single instance): this store is intentionally process-local RAM so public
 * (no-login) analyses never touch the database. Consequences when scaling out:
 *  - results and rate-limit counters are NOT shared between server instances/replicas;
 *  - everything is lost on restart (by design - nothing is persisted).
 * For multi-instance deployments use sticky sessions or back `checkPublicAnalyzeRateLimit`
 * with a shared counter (e.g. Redis) at the edge / API gateway.
 *
 * Tunables (all optional, defaults shown):
 *  PUBLIC_ANALYSIS_TTL_MINUTES=30, PUBLIC_ANALYSIS_MAX_ENTRIES=15,
 *  PUBLIC_ANALYZE_RATE_LIMIT=10 (requests per window per IP), PUBLIC_ANALYZE_RATE_WINDOW_MINUTES=10
 */
function envPositiveInt(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const TTL_MS = envPositiveInt("PUBLIC_ANALYSIS_TTL_MINUTES", 30) * 60 * 1000;
const MAX_ENTRIES = envPositiveInt("PUBLIC_ANALYSIS_MAX_ENTRIES", 15);
const RATE_LIMIT_MAX = envPositiveInt("PUBLIC_ANALYZE_RATE_LIMIT", 10);
const RATE_LIMIT_WINDOW_MS = envPositiveInt("PUBLIC_ANALYZE_RATE_WINDOW_MINUTES", 10) * 60 * 1000;
const RATE_KEYS_SOFT_CAP = 5000;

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

function pruneRateKeys(store: EphemeralStore, now: number, windowMs: number): void {
  if (store.rateHits.size < RATE_KEYS_SOFT_CAP) return;
  for (const [key, hits] of store.rateHits.entries()) {
    if (hits.every((ts) => now - ts >= windowMs)) store.rateHits.delete(key);
  }
}

export function checkPublicAnalyzeRateLimit(ipKey: string, maxPerWindow = RATE_LIMIT_MAX, windowMs = RATE_LIMIT_WINDOW_MS): boolean {
  const store = getStore();
  const now = Date.now();
  pruneRateKeys(store, now, windowMs);
  const prev = (store.rateHits.get(ipKey) ?? []).filter((ts) => now - ts < windowMs);
  if (prev.length >= maxPerWindow) {
    store.rateHits.set(ipKey, prev);
    return false;
  }
  prev.push(now);
  store.rateHits.set(ipKey, prev);
  return true;
}

export function guestScoreData(entry: PublicAnalysisEntry) {
  return {
    analysisSnapshotId: entry.id,
    repositoryName: entry.meta.fullName,
    commitSha: entry.meta.commitSha,
    branch: entry.meta.defaultBranch,
    scorecard: entry.scorecard,
  };
}

export function toClientPublicAnalysisPayload(entry: PublicAnalysisEntry) {
  return {
    scoreToken: signGuestScore(guestScoreData(entry), entry.createdAtMs + TTL_MS),
    diagramToken: signGuestDiagram(entry.diagramData, entry.createdAtMs + TTL_MS),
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
