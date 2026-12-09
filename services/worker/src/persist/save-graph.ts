import type pg from "pg";
import type { BuiltDependencyGraph } from "../graph/build-graph.ts";
import { batchInsert } from "./batch-insert.ts";

const GRAPH_NODE_COLS = [
  "graph_snapshot_id", "id", "kind", "path", "label", "folder", "loc", "function_count", "export_count", "import_count",
  "is_test", "is_config", "is_barrel", "is_entry_point", "directive", "execution_zone", "role",
  "layer", "layer_confidence", "layer_reason", "layer_conflict_note", "community_id",
  "features_raw", "features_norm", "violation_count", "violation_score", "in_cycle", "cycle_ids",
  "is_hub", "is_god", "is_dead", "exports_db_client", "server_only_markers", "workspace_package",
] as const;

const GRAPH_EDGE_COLS = [
  "graph_snapshot_id", "id", "source_id", "target_id", "type", "weight",
  "is_type_only", "is_dynamic", "via_barrel", "crosses_folder", "crosses_feature", "crosses_server_client",
  "is_violation", "violation_type", "severity", "violation_reason", "is_estimated", "evidence", "meta",
] as const;

async function uploadGnnExportWriteOnce(
  userId: string,
  snapshotId: string,
  gzip: Buffer
): Promise<string | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !serviceKey) return null;
  const objectPath = `${userId}/${snapshotId}/gnn_export.json.gz`;
  const url = `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/graph-exports/${objectPath}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      "Content-Type": "application/gzip",
      "x-upsert": "false",
    },
    body: new Uint8Array(gzip),
    signal: AbortSignal.timeout(15000),
  });
  return res.ok ? objectPath : null;
}

async function insertGraphNodes(client: pg.PoolClient, graphSnapshotId: string, graph: BuiltDependencyGraph): Promise<void> {
  await batchInsert(client, {
    table: "public.graph_nodes",
    columns: GRAPH_NODE_COLS,
    jsonbColumns: new Set(["features_raw", "features_norm"]),
    rows: graph.nodes,
    toValues: (n) => [
      graphSnapshotId, n.id, n.kind, n.path, n.label, n.folder, n.loc, n.function_count, n.export_count, n.import_count,
      n.is_test, n.is_config, n.is_barrel, n.is_entry_point, n.directive, n.execution_zone, n.role,
      n.layer, n.layer_confidence, n.layer_reason, n.layer_conflict_note, n.community_id,
      JSON.stringify(n.features_raw), JSON.stringify(n.features_norm), n.violation_count, n.violation_score, n.in_cycle, n.cycle_ids,
      n.is_hub, n.is_god, n.is_dead, n.exports_db_client, n.server_only_markers, n.workspace_package,
    ],
  });
}

async function insertGraphEdgesAndMeta(client: pg.PoolClient, graphSnapshotId: string, graph: BuiltDependencyGraph): Promise<void> {
  await batchInsert(client, {
    table: "public.graph_edges",
    columns: GRAPH_EDGE_COLS,
    jsonbColumns: new Set(["evidence", "meta"]),
    rows: graph.edges,
    toValues: (e) => [
      graphSnapshotId, e.id, e.source_id, e.target_id, e.type, e.weight,
      e.is_type_only, e.is_dynamic, e.via_barrel, e.crosses_folder, e.crosses_feature, e.crosses_server_client,
      e.is_violation, e.violation_type, e.severity, e.violation_reason, e.is_estimated, JSON.stringify(e.evidence), JSON.stringify(e.meta),
    ],
  });
  await batchInsert(client, {
    table: "public.graph_folders",
    columns: ["graph_snapshot_id", "path", "parent_path", "depth", "file_count", "total_file_count"],
    rows: graph.folders,
    toValues: (f) => [graphSnapshotId, f.path, f.parent_path, f.depth, f.file_count, f.total_file_count],
  });
  await batchInsert(client, {
    table: "public.graph_unresolved",
    columns: ["graph_snapshot_id", "id", "source_id", "kind", "expression_text", "reason", "file", "line"],
    rows: graph.unresolved,
    toValues: (u) => [graphSnapshotId, u.id, u.source_id, u.kind, u.expression_text, u.reason, u.file, u.line],
  });
  await batchInsert(client, {
    table: "public.graph_cycles",
    columns: ["graph_snapshot_id", "cycle_id", "size", "node_ids", "path", "edge_ids", "through_barrel", "includes_dynamic"],
    rows: graph.cycles,
    toValues: (c) => [graphSnapshotId, c.cycle_id, c.size, c.node_ids, c.path, c.edge_ids, c.through_barrel, c.includes_dynamic],
  });
}

export async function insertGraphSnapshotInTx(params: {
  readonly client: pg.PoolClient;
  readonly analysisSnapshotId: string;
  readonly userId: string;
  readonly graph: BuiltDependencyGraph;
}): Promise<string> {
  const gnnPath = await uploadGnnExportWriteOnce(params.userId, params.analysisSnapshotId, params.graph.gnnExportGzip).catch(() => null);
  const res = await params.client.query<{ id: string }>(
    `INSERT INTO public.graph_snapshots (
       analysis_snapshot_id, schema_version, graph_hash, node_count, edge_count, unresolved_count,
       repo_vector, normalization_stats, gnn_export_path, gnn_export_sha256,
       depcruise_report, analysis_summary, layer_summary
     ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb)
     RETURNING id`,
    [
      params.analysisSnapshotId, params.graph.schemaVersion, params.graph.graphHash,
      params.graph.nodes.length, params.graph.edges.length, params.graph.unresolved.length,
      JSON.stringify(params.graph.repoVector), JSON.stringify(params.graph.normalizationStats),
      gnnPath, params.graph.gnnExportSha256, JSON.stringify(params.graph.depcruiseReport),
      JSON.stringify(params.graph.analysisSummary), JSON.stringify(params.graph.layerSummary),
    ]
  );
  const graphSnapshotId = res.rows[0]!.id;
  await insertGraphNodes(params.client, graphSnapshotId, params.graph);
  await insertGraphEdgesAndMeta(params.client, graphSnapshotId, params.graph);
  return graphSnapshotId;
}
