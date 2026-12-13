import "server-only";
import crypto from "node:crypto";
import type { CodeSymbolRecord, FileMetricRecord, FindingRecord, GraphSnapshotRecord } from "@gituni/contracts";
import { runPublicAnalysis } from "../../../../../services/worker/src/analysis/public-repo";
import { StaticAnalysisError } from "../../../../../services/worker/src/analysis/run-static-analysis";
import { RetrievalError } from "../../../../../services/worker/src/retrieval/archive";
import { listAllDiagramAvailabilities } from "@/lib/diagrams/availability";
import type { DiagramSnapshotData, SchemaEntityRow, SchemaFieldRow, SchemaRelationRow } from "@/lib/diagrams/types";
import {
  findPublicAnalysisByRepoKey,
  putPublicAnalysis,
  type PublicAnalysisEntry,
} from "./store";

export interface ParsedGitHubRepoRef {
  readonly owner: string;
  readonly name: string;
  readonly normalizedKey: string;
}

export function parsePublicGitHubRepoUrl(raw: string): ParsedGitHubRepoRef | null {
  const trimmed = raw.trim().replace(/\/+$/, "").replace(/\.git$/i, "");
  if (!trimmed) return null;

  const shortMatch = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(trimmed);
  if (shortMatch?.[1] && shortMatch[2]) {
    return { owner: shortMatch[1], name: shortMatch[2], normalizedKey: `${shortMatch[1].toLowerCase()}/${shortMatch[2].toLowerCase()}` };
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) candidate = `https://${candidate}`;
  try {
    const u = new URL(candidate);
    if (!/^(?:www\.)?github\.com$/i.test(u.hostname)) return null;
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts.length < 2) return null;
    const owner = parts[0]!;
    const name = parts[1]!.replace(/\.git$/i, "");
    if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(name)) return null;
    return { owner, name, normalizedKey: `${owner.toLowerCase()}/${name.toLowerCase()}` };
  } catch {
    return null;
  }
}

type PublicAnalysisResult = Awaited<ReturnType<typeof runPublicAnalysis>>;

function buildSchemaRows(rawSchema: PublicAnalysisResult["schema"]): {
  readonly schemaEntities: readonly SchemaEntityRow[];
  readonly schemaFields: readonly SchemaFieldRow[];
  readonly schemaRelations: readonly SchemaRelationRow[];
} {
  const idByName = new Map<string, string>();
  const schemaEntities: SchemaEntityRow[] = rawSchema.entities.map((e, idx) => {
    const id = `ent_${idx}`;
    idByName.set(e.name, id);
    return { id, orm: e.orm, name: e.name, kind: e.kind, source_path: e.sourcePath, start_line: e.startLine };
  });
  const schemaFields: SchemaFieldRow[] = rawSchema.fields
    .map((f) => ({ f, entityId: idByName.get(f.entityName) }))
    .filter((x): x is { readonly f: (typeof rawSchema.fields)[number]; readonly entityId: string } => Boolean(x.entityId))
    .map(({ f, entityId }) => ({
      entity_id: entityId,
      name: f.name,
      data_type: f.dataType,
      is_pk: f.isPk,
      is_nullable: f.isNullable,
      is_unique: f.isUnique,
      is_list: f.isList,
    }));
  const schemaRelations: SchemaRelationRow[] = rawSchema.relations.map((r, idx) => ({
    id: `rel_${idx}`,
    from_entity: r.fromEntity,
    to_entity: r.toEntity,
    from_fields: r.fromFields,
    to_fields: r.toFields,
    cardinality: r.cardinality,
    kind: r.kind,
    source_path: r.sourcePath,
    line: r.line,
  }));
  return { schemaEntities, schemaFields, schemaRelations };
}

function buildGraphAndDiagramContext(
  ids: { readonly id: string; readonly graphId: string; readonly repoKey: string },
  raw: PublicAnalysisResult,
  symbols: readonly CodeSymbolRecord[],
) {
  const meta = raw.meta;
  const graph = raw.dependencyGraph;
  const analyzedAt = raw.analyzedAt;
  const { schemaEntities, schemaFields, schemaRelations } = buildSchemaRows(raw.schema);

  const graphSnapshot: GraphSnapshotRecord = {
    id: ids.graphId, analysis_snapshot_id: ids.id, schema_version: graph.schemaVersion, graph_hash: graph.graphHash,
    node_count: graph.nodes.length, edge_count: graph.edges.length, unresolved_count: graph.unresolved.length,
    repo_vector: graph.repoVector, normalization_stats: graph.normalizationStats, gnn_export_path: null,
    gnn_export_sha256: graph.gnnExportSha256, depcruise_report: graph.depcruiseReport, analysis_summary: graph.analysisSummary,
    layer_summary: graph.layerSummary, created_at: analyzedAt,
  };

  const diagramData: DiagramSnapshotData = {
    repository: { id: `pubrepo_${ids.repoKey}`, full_name: meta.fullName, is_private: false },
    analysisSnapshotId: ids.id, commitSha: meta.commitSha, branch: meta.defaultBranch,
    extractorVersion: raw.extractorVersion, configHash: raw.configHash, tooSmall: raw.tooSmall,
    graphSnapshotId: ids.graphId, schemaVersion: graph.schemaVersion, graphHash: graph.graphHash,
    nodes: graph.nodes, edges: graph.edges, folders: graph.folders, unresolved: graph.unresolved, cycles: graph.cycles,
    symbols, schemaEntities, schemaFields, schemaRelations,
  };
  return { graphSnapshot, diagramData, schemaEntities, analyzedAt };
}

function assemblePublicEntry(repoKey: string, raw: PublicAnalysisResult): PublicAnalysisEntry {
  const id = `pub_${crypto.randomBytes(8).toString("hex")}`;
  const graphId = `pubg_${crypto.randomBytes(6).toString("hex")}`;
  const meta = raw.meta;
  const graph = raw.dependencyGraph;
  const scorecard = raw.scorecard;
  const files: FileMetricRecord[] = raw.fileMetrics.map((f) => ({ ...f, snapshot_id: id }));
  const symbols: CodeSymbolRecord[] = raw.symbols.map((s, idx) => ({ ...s, id: `sym_${idx}`, snapshot_id: id }));
  const findings: FindingRecord[] = raw.findings.map((f, idx) => ({ ...f, id: `fnd_${idx}`, snapshot_id: id }));
  const { graphSnapshot, diagramData, schemaEntities, analyzedAt } = buildGraphAndDiagramContext({ id, graphId, repoKey }, raw, symbols);

  const allowedEvidencePaths = new Set<string>([
    ...files.map((f) => f.path),
    ...findings.flatMap((f) => (f.path ? [f.path] : [])),
    ...schemaEntities.flatMap((e) => (e.source_path ? [e.source_path] : [])),
  ]);

  return {
    id, cacheKey: repoKey, createdAtMs: Date.now(), analyzedAt, meta,
    analyzedFileCount: raw.analyzedFileCount, skippedFileCount: raw.skippedFileCount,
    parseFailureCount: raw.parseFailureCount, tooSmall: raw.tooSmall,
    repoMetrics: raw.repoMetrics, files, symbols, findings, graphSnapshot,
    nodes: graph.nodes, edges: graph.edges, folders: graph.folders, unresolved: graph.unresolved, cycles: graph.cycles,
    diagramData, availabilities: listAllDiagramAvailabilities(diagramData), scorecard,
    qualityBadge: { snapshotId: id, overallScore: scorecard.overallScore, grade: scorecard.grade, gradeLabel: scorecard.gradeLabel },
    allowedEvidencePaths, diagramsByKey: new Map(),
  };
}

export async function runEphemeralPublicAnalysis(
  ref: ParsedGitHubRepoRef,
  options?: { readonly forceRefresh?: boolean },
): Promise<{ readonly ok: true; readonly entry: PublicAnalysisEntry; readonly fromCache: boolean } | { readonly ok: false; readonly status: number; readonly code: string; readonly message: string }> {
  if (!options?.forceRefresh) {
    const cached = findPublicAnalysisByRepoKey(ref.normalizedKey);
    if (cached) return { ok: true, entry: cached, fromCache: true };
  }

  try {
    const result = await runPublicAnalysis(ref.owner, ref.name);
    const entry = assemblePublicEntry(ref.normalizedKey, result);
    putPublicAnalysis(entry);
    return { ok: true, entry, fromCache: false };
  } catch (error) {
    if (error instanceof RetrievalError || error instanceof StaticAnalysisError) {
      const status = error.code === "REPO_NOT_FOUND" ? 404 : error.code === "GITHUB_RATE_LIMITED" ? 429 : 400;
      return { ok: false, status, code: error.code, message: error.message };
    }
    console.error("[gituni] Public analyzer failed", error instanceof Error ? error.name : undefined);
    return { ok: false, status: 500, code: "ANALYSIS_FAILED", message: "Public repository analysis is temporarily unavailable. Please try again shortly." };
  }
}
