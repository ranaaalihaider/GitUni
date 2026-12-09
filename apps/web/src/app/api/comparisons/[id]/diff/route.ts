import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import type { GraphCycleRecord, GraphDiffPayload, GraphEdgeRecord, GraphNodeRecord } from "@gituni/contracts";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";

interface LoadedGraphBundle {
  readonly graphSnapshotId: string;
  readonly repositoryId: string;
  readonly schemaVersion: string;
  readonly extractorVersion: string;
  readonly configHash: string;
  readonly nodes: readonly GraphNodeRecord[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly cycles: readonly GraphCycleRecord[];
  readonly repoVector: Readonly<Record<string, number>>;
}

async function loadBundleByAnalysisSnapshot(analysisSnapshotId: string): Promise<LoadedGraphBundle | null> {
  const admin = createServiceSupabaseClient();
  const { data: snap } = await admin
    .from("analysis_snapshots")
    .select("id, repository_id, extractor_version, config_hash")
    .eq("id", analysisSnapshotId)
    .maybeSingle();
  const { data: gs } = await admin
    .from("graph_snapshots")
    .select("id, schema_version, repo_vector")
    .eq("analysis_snapshot_id", analysisSnapshotId)
    .maybeSingle();
  if (!snap || !gs) return null;

  const [nodesRes, edgesRes, cyclesRes] = await Promise.all([
    admin.from("graph_nodes").select("*").eq("graph_snapshot_id", gs.id),
    admin.from("graph_edges").select("*").eq("graph_snapshot_id", gs.id),
    admin.from("graph_cycles").select("*").eq("graph_snapshot_id", gs.id),
  ]);
  return {
    graphSnapshotId: String(gs.id),
    repositoryId: String(snap.repository_id),
    schemaVersion: String(gs.schema_version),
    extractorVersion: String(snap.extractor_version),
    configHash: String(snap.config_hash),
    nodes: (nodesRes.data as GraphNodeRecord[] | null) ?? [],
    edges: (edgesRes.data as GraphEdgeRecord[] | null) ?? [],
    cycles: (cyclesRes.data as GraphCycleRecord[] | null) ?? [],
    repoVector: (gs.repo_vector as Record<string, number>) ?? {},
  };
}

function buildDiff(base: LoadedGraphBundle, head: LoadedGraphBundle): GraphDiffPayload {
  const incompat =
    base.repositoryId !== head.repositoryId ? "REPOSITORY_MISMATCH"
      : base.schemaVersion !== head.schemaVersion ? "SCHEMA_VERSION_DIFFERS"
      : base.extractorVersion !== head.extractorVersion ? "EXTRACTOR_VERSION_DIFFERS"
      : base.configHash !== head.configHash ? "CONFIG_DIFFERS" : null;
  if (incompat) {
    return { compatible: false, incompatibleReason: incompat, nodesAdded: [], nodesRemoved: [], nodesModified: [], edgesAdded: [], edgesRemoved: [], edgesModified: [], violationsNew: 0, violationsResolved: 0, cyclesNew: 0, cyclesBroken: 0, metricDeltas: {} };
  }
  const bNodes = new Map(base.nodes.filter((n) => n.kind === "file").map((n) => [n.id, n]));
  const hNodes = new Map(head.nodes.filter((n) => n.kind === "file").map((n) => [n.id, n]));
  const nodesAdded = [...hNodes.keys()].filter((id) => !bNodes.has(id)).sort();
  const nodesRemoved = [...bNodes.keys()].filter((id) => !hNodes.has(id)).sort();
  const nodesModified = [...hNodes.entries()].filter(([id, hn]) => {
    const bn = bNodes.get(id);
    return bn && (bn.loc !== hn.loc || bn.layer !== hn.layer || bn.violation_count !== hn.violation_count || bn.in_cycle !== hn.in_cycle);
  }).map(([id]) => id).sort();

  const mk = (e: GraphEdgeRecord) => `${e.source_id}|${e.target_id}|${e.type}|${e.is_type_only}|${e.is_dynamic}|${e.via_barrel}`;
  const bEdges = new Map(base.edges.map((e) => [mk(e), e]));
  const hEdges = new Map(head.edges.map((e) => [mk(e), e]));
  const edgesAdded = [...hEdges.entries()].filter(([k]) => !bEdges.has(k)).map(([, e]) => e.id).sort();
  const edgesRemoved = [...bEdges.entries()].filter(([k]) => !hEdges.has(k)).map(([, e]) => e.id).sort();
  const edgesModified = [...hEdges.entries()].filter(([k, he]) => {
    const be = bEdges.get(k);
    return be && (be.weight !== he.weight || be.is_violation !== he.is_violation || be.severity !== he.severity);
  }).map(([, e]) => e.id).sort();

  const violationsNew = [...hEdges.entries()].filter(([k, he]) => he.is_violation && !bEdges.get(k)?.is_violation).length;
  const violationsResolved = [...bEdges.entries()].filter(([k, be]) => be.is_violation && !hEdges.get(k)?.is_violation).length;
  const deltaKeys = ["file_count", "dependency_edge_count", "violation_total", "cycle_count", "avg_cc", "avg_mi", "unknown_layer_ratio"];
  const metricDeltas = Object.fromEntries(deltaKeys.map((k) => [k, Number(((head.repoVector[k] ?? 0) - (base.repoVector[k] ?? 0)).toFixed(6))]));

  return { compatible: true, incompatibleReason: null, nodesAdded, nodesRemoved, nodesModified, edgesAdded, edgesRemoved, edgesModified, violationsNew, violationsResolved, cyclesNew: Math.max(0, head.cycles.length - base.cycles.length), cyclesBroken: Math.max(0, base.cycles.length - head.cycles.length), metricDeltas };
}

export async function GET(
  _request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> }
) {
  const { id } = await context.params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ code: "UNAUTHORIZED", message: "Sign in required." }, { status: 401 });

  const { data: cmp } = await supabase.from("commit_comparisons").select("*").eq("id", id).maybeSingle();
  if (!cmp) return NextResponse.json({ code: "NOT_FOUND", message: "Comparison not found." }, { status: 404 });
  if (!cmp.base_snapshot_id || !cmp.head_snapshot_id) {
    return NextResponse.json({ status: "waiting_for_analysis", message: "Both commits must finish analysis before computing a graph diff." }, { status: 202 });
  }

  const [base, head] = await Promise.all([loadBundleByAnalysisSnapshot(cmp.base_snapshot_id), loadBundleByAnalysisSnapshot(cmp.head_snapshot_id)]);
  if (!base || !head) return NextResponse.json({ code: "MISSING_DATA", message: "Graph snapshots are not ready yet." }, { status: 409 });

  const admin = createServiceSupabaseClient();
  const { data: cached } = await admin.from("graph_diffs").select("*").eq("base_graph_snapshot_id", base.graphSnapshotId).eq("head_graph_snapshot_id", head.graphSnapshotId).maybeSingle();
  if (cached) return NextResponse.json({ diff: cached });

  const diffPayload = buildDiff(base, head);
  const diffHash = crypto.createHash("sha256").update(JSON.stringify(diffPayload)).digest("hex");
  const { data: saved, error } = await admin
    .from("graph_diffs")
    .insert({ base_graph_snapshot_id: base.graphSnapshotId, head_graph_snapshot_id: head.graphSnapshotId, compatible: diffPayload.compatible, incompatible_reason: diffPayload.incompatibleReason, diff: diffPayload, diff_hash: diffHash })
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") {
      const { data: raced } = await admin
        .from("graph_diffs")
        .select("*")
        .eq("base_graph_snapshot_id", base.graphSnapshotId)
        .eq("head_graph_snapshot_id", head.graphSnapshotId)
        .maybeSingle();
      if (raced) return NextResponse.json({ diff: raced });
    }
    return NextResponse.json({ code: "DIFF_SAVE_FAILED", message: "Could not save graph diff." }, { status: 500 });
  }
  return NextResponse.json({ diff: saved });
}
