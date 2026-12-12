import "server-only";
import type {
  GraphCycleRecord,
  GraphEdgeRecord,
  GraphNodeRecord,
  GraphSnapshotRecord,
  GraphUnresolvedRecord,
} from "@gituni/contracts";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllPaged } from "@/lib/supabase/paginate";

export interface GraphWorkspaceData {
  readonly graphSnapshot: GraphSnapshotRecord;
  readonly nodes: readonly GraphNodeRecord[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly unresolved: readonly GraphUnresolvedRecord[];
  readonly cycles: readonly GraphCycleRecord[];
}

export async function getGraphWorkspaceData(analysisSnapshotId: string): Promise<GraphWorkspaceData | null> {
  const supabase = await createServerSupabaseClient();
  const { data: snap } = await supabase
    .from("graph_snapshots")
    .select("*")
    .eq("analysis_snapshot_id", analysisSnapshotId)
    .maybeSingle();

  if (!snap) return null;
  const gid = String(snap.id);

  const [nodes, edges, unresolved, cycles] = await Promise.all([
    fetchAllPaged<GraphNodeRecord>((from, to) => supabase.from("graph_nodes").select("*").eq("graph_snapshot_id", gid).order("id", { ascending: true }).range(from, to)),
    fetchAllPaged<GraphEdgeRecord>((from, to) => supabase.from("graph_edges").select("*").eq("graph_snapshot_id", gid).order("id", { ascending: true }).range(from, to)),
    fetchAllPaged<GraphUnresolvedRecord>((from, to) => supabase.from("graph_unresolved").select("*").eq("graph_snapshot_id", gid).order("file", { ascending: true }).range(from, to)),
    fetchAllPaged<GraphCycleRecord>((from, to) => supabase.from("graph_cycles").select("*").eq("graph_snapshot_id", gid).order("cycle_id", { ascending: true }).range(from, to)),
  ]);

  return {
    graphSnapshot: snap as GraphSnapshotRecord,
    nodes,
    edges,
    unresolved,
    cycles,
  };
}
