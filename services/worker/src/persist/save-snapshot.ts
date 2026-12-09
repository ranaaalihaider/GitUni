import type pg from "pg";
import type { StaticAnalysisOutput } from "../analysis/run-static-analysis.ts";
import { batchInsert } from "./batch-insert.ts";
import { insertGraphSnapshotInTx } from "./save-graph.ts";
import { evaluateQualityScorecard } from "../quality/evaluate.ts";

export interface SaveSnapshotJobContext {
  readonly jobId: string;
  readonly repositoryId: string;
  readonly userId: string;
  readonly commitSha: string;
  readonly branch: string;
  readonly commitMessageFirstLine: string | null;
  readonly isPrivate: boolean;
  readonly retrievingMs: number;
  readonly totalStartMs: number;
}

const FILE_METRIC_COLS = [
  "snapshot_id", "path", "folder", "ext", "workspace_package", "is_test", "is_config", "is_barrel", "is_entry_point", "directive", "role", "content_hash",
  "loc", "sloc", "comment_lines", "blank_lines", "function_count", "class_count", "component_count", "export_count", "import_count",
  "cc_avg", "cc_max", "cc_sum", "cognitive_avg", "cognitive_max", "max_nesting", "longest_function_loc", "max_params", "max_statements", "max_nested_callbacks",
  "halstead_volume", "halstead_difficulty", "halstead_effort", "maintainability_index", "comment_ratio", "duplication_ratio",
  "any_count", "ts_ignore_count", "ts_expect_error_count", "non_null_count", "hooks_used", "props_count_max",
  "fan_in", "fan_out", "instability", "cbo", "depth_from_entry", "lcom4_max", "wmc_max", "has_matching_test", "parse_status",
] as const;

async function upsertAnalysisConfig(client: pg.PoolClient, analysis: StaticAnalysisOutput): Promise<string> {
  const res = await client.query<{ id: string }>(
    `INSERT INTO public.analysis_configs (name, version, config, config_hash, is_active)
     VALUES ('thresholds', $1, $2::jsonb, $3, true)
     ON CONFLICT (config_hash) DO UPDATE SET version = EXCLUDED.version RETURNING id`,
    [analysis.configVersion, JSON.stringify({ version: analysis.configVersion, raw_yaml: analysis.configRawYaml }), analysis.configHash]
  );
  return res.rows[0]!.id;
}

async function insertSnapshotHeader(
  client: pg.PoolClient,
  ctx: SaveSnapshotJobContext,
  configId: string,
  analysis: StaticAnalysisOutput
): Promise<{ readonly snapshotId: string; readonly analyzedCount: number }> {
  const analyzedCount = analysis.fileMetrics.filter((f) => f.parse_status !== "skipped").length;
  const snapRes = await client.query<{ id: string }>(
    `INSERT INTO public.analysis_snapshots (
       job_id, repository_id, user_id, commit_sha, branch, commit_message_first_line,
       is_private, extractor_version, config_id, config_hash,
       file_count, analyzed_file_count, skipped_file_count, parse_failure_count,
       too_small, repo_metrics, workspace_info
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17::jsonb)
     RETURNING id`,
    [
      ctx.jobId, ctx.repositoryId, ctx.userId, ctx.commitSha, ctx.branch, ctx.commitMessageFirstLine,
      ctx.isPrivate, analysis.extractorVersion, configId, analysis.configHash,
      analysis.fileMetrics.length, analyzedCount, analysis.discovery.skippedFiles.length, analysis.parseFailureCount,
      analysis.discovery.tooSmall, JSON.stringify(analysis.repoMetrics),
      JSON.stringify({ ...analysis.discovery.workspaceInfo, folderDesignMetrics: analysis.folderDesignMetrics }),
    ]
  );
  return { snapshotId: snapRes.rows[0]!.id, analyzedCount };
}

async function insertFileMetrics(client: pg.PoolClient, snapshotId: string, analysis: StaticAnalysisOutput): Promise<void> {
  await batchInsert(client, {
    table: "public.file_metrics",
    columns: FILE_METRIC_COLS,
    rows: analysis.fileMetrics,
    toValues: (f) => [
      snapshotId, f.path, f.folder, f.ext, f.workspace_package, f.is_test, f.is_config, f.is_barrel, f.is_entry_point, f.directive, f.role, f.content_hash,
      f.loc, f.sloc, f.comment_lines, f.blank_lines, f.function_count, f.class_count, f.component_count, f.export_count, f.import_count,
      f.cc_avg, f.cc_max, f.cc_sum, f.cognitive_avg, f.cognitive_max, f.max_nesting, f.longest_function_loc, f.max_params, f.max_statements, f.max_nested_callbacks,
      f.halstead_volume, f.halstead_difficulty, f.halstead_effort, f.maintainability_index, f.comment_ratio, f.duplication_ratio,
      f.any_count, f.ts_ignore_count, f.ts_expect_error_count, f.non_null_count, f.hooks_used, f.props_count_max,
      f.fan_in, f.fan_out, f.instability, f.cbo, f.depth_from_entry, f.lcom4_max, f.wmc_max, f.has_matching_test, f.parse_status,
    ],
  });
}

async function insertSymbolsAndFindings(client: pg.PoolClient, snapshotId: string, analysis: StaticAnalysisOutput): Promise<void> {
  await batchInsert(client, {
    table: "public.code_symbols",
    columns: ["snapshot_id", "path", "kind", "name", "start_line", "end_line", "start_col", "exported", "loc", "cc", "cognitive", "params", "statements", "max_nesting", "parent_symbol", "extends_name", "implements_names", "members"],
    jsonbColumns: new Set(["members"]),
    rows: analysis.symbols,
    toValues: (s) => [snapshotId, s.path, s.kind, s.name, s.start_line, s.end_line, s.start_col, s.exported, s.loc, s.cc, s.cognitive, s.params, s.statements, s.max_nesting, s.parent_symbol, s.extends_name, s.implements_names, JSON.stringify(s.members)],
  });
  await batchInsert(client, {
    table: "public.findings",
    columns: ["snapshot_id", "source_module", "rule_id", "category", "severity", "title", "message", "path", "line_start", "line_end", "evidence", "estimated"],
    jsonbColumns: new Set(["evidence"]),
    rows: analysis.findings,
    toValues: (f) => [snapshotId, f.source_module, f.rule_id, f.category, f.severity, f.title, f.message, f.path, f.line_start, f.line_end, JSON.stringify(f.evidence), f.estimated],
  });
}

async function insertSchemas(client: pg.PoolClient, snapshotId: string, analysis: StaticAnalysisOutput): Promise<void> {
  const entityIds = new Map<string, string>();
  for (const e of analysis.schema.entities) {
    const res = await client.query<{ id: string }>(
      `INSERT INTO public.schema_entities (snapshot_id, orm, name, kind, source_path, start_line) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [snapshotId, e.orm, e.name, e.kind, e.sourcePath, e.startLine]
    );
    entityIds.set(e.name, res.rows[0]!.id);
  }
  const fieldsWithIds = analysis.schema.fields
    .map((field) => ({ field, entityId: entityIds.get(field.entityName) }))
    .filter((item): item is { readonly field: (typeof analysis.schema.fields)[number]; readonly entityId: string } => Boolean(item.entityId));
  await batchInsert(client, {
    table: "public.schema_fields",
    columns: ["entity_id", "snapshot_id", "name", "data_type", "is_pk", "is_nullable", "is_unique", "is_list", "default_expr", "line"],
    rows: fieldsWithIds,
    toValues: ({ field, entityId }) => [entityId, snapshotId, field.name, field.dataType, field.isPk, field.isNullable, field.isUnique, field.isList, field.defaultExpr, field.line],
  });
  await batchInsert(client, {
    table: "public.schema_relations",
    columns: ["snapshot_id", "from_entity", "to_entity", "from_fields", "to_fields", "cardinality", "kind", "source_path", "line"],
    rows: analysis.schema.relations,
    toValues: (rel) => [snapshotId, rel.fromEntity, rel.toEntity, rel.fromFields, rel.toFields, rel.cardinality, rel.kind, rel.sourcePath, rel.line],
  });
}

export async function saveSnapshotAtomic(pool: pg.Pool, ctx: SaveSnapshotJobContext, analysis: StaticAnalysisOutput): Promise<string> {
  const persistStart = Date.now();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const configId = await upsertAnalysisConfig(client, analysis);
    const { snapshotId, analyzedCount } = await insertSnapshotHeader(client, ctx, configId, analysis);
    await insertFileMetrics(client, snapshotId, analysis);
    await insertSymbolsAndFindings(client, snapshotId, analysis);
    await insertSchemas(client, snapshotId, analysis);
    await insertGraphSnapshotInTx({ client, analysisSnapshotId: snapshotId, userId: ctx.userId, graph: analysis.dependencyGraph });
    const scorecard = evaluateQualityScorecard({
      repoMetrics: analysis.repoMetrics,
      repoVector: analysis.dependencyGraph.repoVector,
      analyzedFileCount: analyzedCount,
      tooSmall: analysis.discovery.tooSmall,
    });
    await client.query(
      `INSERT INTO public.snapshot_quality_scores (snapshot_id, overall_score, grade, evaluator_version, scorecard)
       VALUES ($1, $2, $3::public.quality_grade, $4, $5::jsonb)
       ON CONFLICT (snapshot_id) DO UPDATE
       SET overall_score = EXCLUDED.overall_score, grade = EXCLUDED.grade, evaluator_version = EXCLUDED.evaluator_version, scorecard = EXCLUDED.scorecard`,
      [snapshotId, scorecard.overallScore, scorecard.grade, scorecard.evaluatorVersion, JSON.stringify(scorecard)]
    );

    const timings = { retrieving_ms: ctx.retrievingMs, ...analysis.stageTimingsMs, persisting_ms: Date.now() - persistStart, total_ms: Date.now() - ctx.totalStartMs };
    await client.query(`UPDATE public.analysis_jobs SET status = 'completed', stage = 'completed', progress = 100, stage_timings = $2::jsonb, finished_at = now() WHERE id = $1`, [ctx.jobId, JSON.stringify(timings)]);
    await client.query(
      `UPDATE public.commit_comparisons
       SET base_snapshot_id = CASE WHEN base_commit_sha = $2 THEN $3 ELSE base_snapshot_id END,
           head_snapshot_id = CASE WHEN head_commit_sha = $2 THEN $3 ELSE head_snapshot_id END,
           status = CASE
             WHEN (CASE WHEN base_commit_sha = $2 THEN $3 ELSE base_snapshot_id END) IS NOT NULL
              AND (CASE WHEN head_commit_sha = $2 THEN $3 ELSE head_snapshot_id END) IS NOT NULL
             THEN 'ready'::public.comparison_status
             ELSE status
           END
       WHERE repository_id = $1 AND (base_commit_sha = $2 OR head_commit_sha = $2)`,
      [ctx.repositoryId, ctx.commitSha, snapshotId]
    );
    await client.query(`INSERT INTO public.analysis_job_events (job_id, stage, level, message) VALUES ($1, 'completed', 'info', $2)`, [ctx.jobId, `Static analysis completed (${analyzedCount} files, ${analysis.findings.length} findings).`]);
    await client.query("COMMIT");
    return snapshotId;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
