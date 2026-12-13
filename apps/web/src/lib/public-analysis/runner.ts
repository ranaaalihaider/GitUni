import "server-only";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type {
  CodeSymbolRecord,
  FileMetricRecord,
  FindingRecord,
  GraphCycleRecord,
  GraphEdgeRecord,
  GraphFolderRecord,
  GraphNodeRecord,
  GraphSnapshotRecord,
  GraphUnresolvedRecord,
  QualityScorecard,
  RepoMetricsSummary,
} from "@gituni/contracts";
import { listAllDiagramAvailabilities } from "@/lib/diagrams/availability";
import type { DiagramSnapshotData, SchemaEntityRow, SchemaFieldRow, SchemaRelationRow } from "@/lib/diagrams/types";
import {
  findPublicAnalysisByRepoKey,
  putPublicAnalysis,
  type PublicAnalysisEntry,
  type PublicRepoMeta,
} from "./store";

const execFileAsync = promisify(execFile);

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

function resolveWorkerScriptPath(): string {
  const candidates = [
    path.resolve(process.cwd(), "services/worker/src/cli/analyze-public-repo.ts"),
    path.resolve(process.cwd(), "../../services/worker/src/cli/analyze-public-repo.ts"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(/* turbopackIgnore: true */ p)) return p;
  }
  throw new Error("Public analyzer worker script not found.");
}

interface RawWorkerOutput {
  readonly ok: boolean;
  readonly code?: string;
  readonly message?: string;
  readonly meta?: PublicRepoMeta;
  readonly analyzedAt?: string;
  readonly analyzedFileCount?: number;
  readonly skippedFileCount?: number;
  readonly parseFailureCount?: number;
  readonly tooSmall?: boolean;
  readonly extractorVersion?: string;
  readonly configHash?: string;
  readonly repoMetrics?: RepoMetricsSummary;
  readonly fileMetrics?: readonly Omit<FileMetricRecord, "snapshot_id">[];
  readonly symbols?: readonly CodeSymbolRecord[];
  readonly findings?: readonly FindingRecord[];
  readonly schema?: {
    readonly entities: readonly { readonly orm: string; readonly name: string; readonly kind: string; readonly sourcePath: string; readonly startLine: number }[];
    readonly fields: readonly { readonly entityName: string; readonly name: string; readonly dataType: string; readonly isPk: boolean; readonly isNullable: boolean; readonly isUnique: boolean; readonly isList: boolean }[];
    readonly relations: readonly { readonly fromEntity: string; readonly toEntity: string; readonly fromFields: readonly string[]; readonly toFields: readonly string[]; readonly cardinality: string; readonly kind: string; readonly sourcePath: string; readonly line: number }[];
  };
  readonly dependencyGraph?: {
    readonly schemaVersion: string;
    readonly graphHash: string;
    readonly nodes: readonly GraphNodeRecord[];
    readonly edges: readonly GraphEdgeRecord[];
    readonly folders: readonly GraphFolderRecord[];
    readonly unresolved: readonly GraphUnresolvedRecord[];
    readonly cycles: readonly GraphCycleRecord[];
    readonly repoVector: Readonly<Record<string, number>>;
    readonly normalizationStats: Readonly<Record<string, Readonly<Record<string, number>>>>;
    readonly gnnExportSha256: string | null;
    readonly depcruiseReport: Readonly<Record<string, unknown>>;
    readonly analysisSummary: Readonly<Record<string, unknown>>;
    readonly layerSummary: Readonly<Record<string, number>>;
  };
  readonly scorecard?: QualityScorecard;
}

function buildSchemaRows(rawSchema: NonNullable<RawWorkerOutput["schema"]>): {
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
  raw: RawWorkerOutput,
  symbols: readonly CodeSymbolRecord[],
) {
  const meta = raw.meta!;
  const graph = raw.dependencyGraph!;
  const analyzedAt = raw.analyzedAt ?? new Date().toISOString();
  const { schemaEntities, schemaFields, schemaRelations } = buildSchemaRows(raw.schema ?? { entities: [], fields: [], relations: [] });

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
    extractorVersion: raw.extractorVersion ?? "3.0.0", configHash: raw.configHash ?? "default", tooSmall: Boolean(raw.tooSmall),
    graphSnapshotId: ids.graphId, schemaVersion: graph.schemaVersion, graphHash: graph.graphHash,
    nodes: graph.nodes, edges: graph.edges, folders: graph.folders, unresolved: graph.unresolved, cycles: graph.cycles,
    symbols, schemaEntities, schemaFields, schemaRelations,
  };
  return { graphSnapshot, diagramData, schemaEntities, analyzedAt };
}

function assemblePublicEntry(repoKey: string, raw: RawWorkerOutput): PublicAnalysisEntry {
  const id = `pub_${crypto.randomBytes(8).toString("hex")}`;
  const graphId = `pubg_${crypto.randomBytes(6).toString("hex")}`;
  const meta = raw.meta!;
  const graph = raw.dependencyGraph!;
  const scorecard = raw.scorecard!;
  const files: FileMetricRecord[] = (raw.fileMetrics ?? []).map((f) => ({ ...f, snapshot_id: id }));
  const symbols: CodeSymbolRecord[] = (raw.symbols ?? []).map((s, idx) => ({ ...s, id: `sym_${idx}`, snapshot_id: id }));
  const findings: FindingRecord[] = (raw.findings ?? []).map((f, idx) => ({ ...f, id: `fnd_${idx}`, snapshot_id: id }));
  const { graphSnapshot, diagramData, schemaEntities, analyzedAt } = buildGraphAndDiagramContext({ id, graphId, repoKey }, raw, symbols);

  const allowedEvidencePaths = new Set<string>([
    ...files.map((f) => f.path),
    ...findings.flatMap((f) => (f.path ? [f.path] : [])),
    ...schemaEntities.flatMap((e) => (e.source_path ? [e.source_path] : [])),
  ]);

  return {
    id, cacheKey: repoKey, createdAtMs: Date.now(), analyzedAt, meta,
    analyzedFileCount: raw.analyzedFileCount ?? files.length, skippedFileCount: raw.skippedFileCount ?? 0,
    parseFailureCount: raw.parseFailureCount ?? 0, tooSmall: Boolean(raw.tooSmall),
    repoMetrics: raw.repoMetrics!, files, symbols, findings, graphSnapshot,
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

  const outPath = path.join(os.tmpdir(), `gituni-pub-${crypto.randomBytes(8).toString("hex")}.json`);

  try {
    const scriptPath = resolveWorkerScriptPath();
    const workerCwd = path.resolve(path.dirname(scriptPath), "../..");
    let processError: (NodeJS.ErrnoException & { signal?: string }) | undefined;
    await execFileAsync(process.execPath, ["--experimental-strip-types", scriptPath, ref.owner, ref.name, outPath], {
      cwd: workerCwd,
      timeout: 120_000,
      maxBuffer: 10 * 1024 * 1024,
      env: process.env,
    }).catch((error: NodeJS.ErrnoException & { signal?: string }) => {
      processError = error;
    });

    const rawText = await fsp.readFile(outPath, "utf8").catch(() => "");
    if (!rawText) {
      console.error("[gituni] Public analyzer produced no result", { code: processError?.code, signal: processError?.signal });
      return { ok: false, status: 500, code: "ANALYSIS_FAILED", message: "Public repository analysis did not finish. Please try again shortly." };
    }
    const parsed = JSON.parse(rawText) as RawWorkerOutput;
    if (!parsed.ok || !parsed.meta || !parsed.dependencyGraph || !parsed.scorecard || !parsed.repoMetrics) {
      const code = parsed.code ?? "ANALYSIS_FAILED";
      const status = code === "REPO_NOT_FOUND" ? 404 : code === "GITHUB_RATE_LIMITED" ? 429 : 400;
      return { ok: false, status, code, message: parsed.message ?? "Could not analyze this public repository." };
    }

    const entry = assemblePublicEntry(ref.normalizedKey, parsed);
    putPublicAnalysis(entry);
    return { ok: true, entry, fromCache: false };
  } catch (error) {
    console.error("[gituni] Could not load public analyzer or its result", error instanceof Error ? error.name : undefined);
    return { ok: false, status: 500, code: "ANALYSIS_FAILED", message: "Public repository analysis is temporarily unavailable. Please try again shortly." };
  } finally {
    await fsp.rm(outPath, { force: true }).catch(() => {});
  }
}
