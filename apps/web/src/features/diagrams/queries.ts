import "server-only";
import type {
  CodeSymbolRecord,
  GraphCycleRecord,
  GraphEdgeRecord,
  GraphFolderRecord,
  GraphNodeRecord,
  GraphUnresolvedRecord,
} from "@gituni/contracts";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllPaged } from "@/lib/supabase/paginate";
import type {
  DiagramSnapshotData,
  SchemaEntityRow,
  SchemaFieldRow,
  SchemaRelationRow,
} from "@/lib/diagrams/types";

async function resolveAnalysisSnapshotRow(analysisOrGraphId: string) {
  const supabase = await createServerSupabaseClient();
  const cols = "id, commit_sha, branch, extractor_version, config_hash, too_small, repositories!inner(id, full_name, is_private)";
  const { data: direct } = await supabase.from("analysis_snapshots").select(cols).eq("id", analysisOrGraphId).maybeSingle();
  if (direct) return direct;
  const { data: gsLookup } = await supabase.from("graph_snapshots").select("analysis_snapshot_id").eq("id", analysisOrGraphId).maybeSingle();
  if (!gsLookup) return null;
  const { data: viaGs } = await supabase.from("analysis_snapshots").select(cols).eq("id", gsLookup.analysis_snapshot_id).maybeSingle();
  return viaGs;
}

export async function loadDiagramSnapshotData(analysisOrGraphId: string): Promise<DiagramSnapshotData | null> {
  const supabase = await createServerSupabaseClient();
  const snap = await resolveAnalysisSnapshotRow(analysisOrGraphId);
  if (!snap) return null;
  const { data: gs } = await supabase.from("graph_snapshots").select("id, schema_version, graph_hash").eq("analysis_snapshot_id", snap.id).maybeSingle();
  if (!gs) return null;

  const [nodes, edges, folders, unresolved, cycles, symbols, schemaEntities, schemaFields, schemaRelations] = await Promise.all([
    fetchAllPaged<GraphNodeRecord>((from, to) => supabase.from("graph_nodes").select("*").eq("graph_snapshot_id", gs.id).order("id", { ascending: true }).range(from, to)),
    fetchAllPaged<GraphEdgeRecord>((from, to) => supabase.from("graph_edges").select("*").eq("graph_snapshot_id", gs.id).order("id", { ascending: true }).range(from, to)),
    fetchAllPaged<GraphFolderRecord>((from, to) => supabase.from("graph_folders").select("*").eq("graph_snapshot_id", gs.id).order("path", { ascending: true }).range(from, to)),
    fetchAllPaged<GraphUnresolvedRecord>((from, to) => supabase.from("graph_unresolved").select("*").eq("graph_snapshot_id", gs.id).order("id", { ascending: true }).range(from, to)),
    fetchAllPaged<GraphCycleRecord>((from, to) => supabase.from("graph_cycles").select("*").eq("graph_snapshot_id", gs.id).order("cycle_id", { ascending: true }).range(from, to)),
    fetchAllPaged<CodeSymbolRecord>((from, to) => supabase.from("code_symbols").select("*").eq("snapshot_id", snap.id).order("id", { ascending: true }).range(from, to)),
    fetchAllPaged<SchemaEntityRow>((from, to) => supabase.from("schema_entities").select("id, orm, name, kind, source_path, start_line").eq("snapshot_id", snap.id).order("id", { ascending: true }).range(from, to)),
    fetchAllPaged<SchemaFieldRow>((from, to) => supabase.from("schema_fields").select("entity_id, name, data_type, is_pk, is_nullable, is_unique, is_list").eq("snapshot_id", snap.id).order("id", { ascending: true }).range(from, to)),
    fetchAllPaged<SchemaRelationRow>((from, to) => supabase.from("schema_relations").select("id, from_entity, to_entity, from_fields, to_fields, cardinality, kind, source_path, line").eq("snapshot_id", snap.id).order("id", { ascending: true }).range(from, to)),
  ]);
  const repoRow = Array.isArray(snap.repositories) ? snap.repositories[0] : snap.repositories;
  return {
    repository: { id: String(repoRow?.id ?? ""), full_name: String(repoRow?.full_name ?? ""), is_private: Boolean(repoRow?.is_private) },
    analysisSnapshotId: String(snap.id), commitSha: String(snap.commit_sha), branch: String(snap.branch),
    extractorVersion: String(snap.extractor_version), configHash: String(snap.config_hash), tooSmall: Boolean(snap.too_small),
    graphSnapshotId: String(gs.id), schemaVersion: String(gs.schema_version), graphHash: String(gs.graph_hash),
    nodes, edges, folders, unresolved, cycles, symbols, schemaEntities, schemaFields, schemaRelations,
  };
}
