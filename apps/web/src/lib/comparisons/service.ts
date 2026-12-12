import crypto from "node:crypto";
import type { GraphCycleRecord, GraphDiffPayload, GraphEdgeRecord, GraphNodeRecord } from "@gituni/contracts";
import { createServerSupabaseClient, getVerifiedUser } from "@/lib/supabase/server";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { enqueueAnalysisJob } from "@/lib/repositories/job-service";
import { buildDiff, type LoadedGraphBundle } from "./graph-diff";

type Supabase = Awaited<ReturnType<typeof createServerSupabaseClient>>;
type Admin = ReturnType<typeof createServiceSupabaseClient>;

export interface ComparisonInput {
  readonly repositoryId: string;
  readonly branch: string;
  readonly baseCommitSha: string;
  readonly headCommitSha: string;
}

export interface ComparisonContext {
  readonly supabase: Supabase;
  readonly userId: string;
}

export interface ServiceFailure {
  readonly ok: false;
  readonly status: number;
  readonly code: string;
  readonly message: string;
}

export type AuthResult = { readonly ok: true; readonly ctx: ComparisonContext } | ServiceFailure;
export type ListResult = { readonly ok: true; readonly comparisons: unknown[] } | ServiceFailure;
export type CreateResult =
  | { readonly ok: true; readonly comparison: unknown; readonly baseJob: unknown; readonly headJob: unknown }
  | ServiceFailure;
export type DiffResult =
  | { readonly ok: true; readonly waiting: false; readonly diff: unknown }
  | { readonly ok: true; readonly waiting: true; readonly message: string }
  | ServiceFailure;

function fail(status: number, code: string, message: string): ServiceFailure {
  return { ok: false, status, code, message };
}

export async function authenticateComparisonUser(): Promise<AuthResult> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return fail(401, "UNAUTHORIZED", "Authentication required.");
  return { ok: true, ctx: { supabase: supabase as Supabase, userId: user.id } };
}

export async function listComparisons(ctx: ComparisonContext): Promise<ListResult> {
  const { data } = await ctx.supabase.from("commit_comparisons").select("*").order("created_at", { ascending: false }).limit(30);
  return { ok: true, comparisons: data ?? [] };
}

async function findLatestSnapshotId(admin: Admin, repoId: string, commitSha: string): Promise<string | null> {
  const { data } = await admin
    .from("analysis_snapshots")
    .select("id")
    .eq("repository_id", repoId)
    .eq("commit_sha", commitSha)
    .order("completed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.id ? String(data.id) : null;
}

export async function createComparison(ctx: ComparisonContext, input: ComparisonInput): Promise<CreateResult> {
  const { data: repo } = await ctx.supabase.from("repositories").select("id, validation_status").eq("id", input.repositoryId).maybeSingle();
  if (!repo) return fail(404, "NOT_FOUND", "Repository not found.");
  if (repo.validation_status !== "accepted") {
    return fail(400, "REPOSITORY_NOT_VALIDATED", "Repository must pass validation before comparing commits.");
  }
  return createComparisonAndQueue(ctx.userId, input);
}

function enqueueIfMissing(userId: string, input: ComparisonInput, existingId: string | null, commitSha: string) {
  if (existingId) return Promise.resolve(null);
  return enqueueAnalysisJob({ userId, repositoryId: input.repositoryId, branch: input.branch, commitSha, trigger: "comparison" });
}

async function createComparisonAndQueue(userId: string, input: ComparisonInput): Promise<CreateResult> {
  const admin = createServiceSupabaseClient();
  const [existingBaseId, existingHeadId] = await Promise.all([
    findLatestSnapshotId(admin, input.repositoryId, input.baseCommitSha),
    findLatestSnapshotId(admin, input.repositoryId, input.headCommitSha),
  ]);
  const bothReady = Boolean(existingBaseId && existingHeadId);
  const { data: comparison, error } = await admin
    .from("commit_comparisons")
    .upsert(
      {
        user_id: userId,
        repository_id: input.repositoryId,
        base_commit_sha: input.baseCommitSha,
        head_commit_sha: input.headCommitSha,
        base_snapshot_id: existingBaseId,
        head_snapshot_id: existingHeadId,
        status: bothReady ? "ready" : "waiting_for_analysis",
      },
      { onConflict: "repository_id,base_commit_sha,head_commit_sha,user_id" }
    )
    .select("*")
    .single();
  if (error || !comparison) return fail(500, "COMPARISON_FAILED", "Could not create commit comparison.");
  const [baseJob, headJob] = await Promise.all([
    enqueueIfMissing(userId, input, existingBaseId, input.baseCommitSha),
    enqueueIfMissing(userId, input, existingHeadId, input.headCommitSha),
  ]);
  return { ok: true, comparison, baseJob: baseJob?.ok ? baseJob.job : null, headJob: headJob?.ok ? headJob.job : null };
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

async function findCachedDiff(admin: Admin, base: LoadedGraphBundle, head: LoadedGraphBundle) {
  const { data } = await admin
    .from("graph_diffs")
    .select("*")
    .eq("base_graph_snapshot_id", base.graphSnapshotId)
    .eq("head_graph_snapshot_id", head.graphSnapshotId)
    .maybeSingle();
  return data;
}

async function saveDiff(admin: Admin, base: LoadedGraphBundle, head: LoadedGraphBundle): Promise<DiffResult> {
  const diffPayload: GraphDiffPayload = buildDiff(base, head);
  const diffHash = crypto.createHash("sha256").update(JSON.stringify(diffPayload)).digest("hex");
  const { data: saved, error } = await admin
    .from("graph_diffs")
    .insert({ base_graph_snapshot_id: base.graphSnapshotId, head_graph_snapshot_id: head.graphSnapshotId, compatible: diffPayload.compatible, incompatible_reason: diffPayload.incompatibleReason, diff: diffPayload, diff_hash: diffHash })
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") {
      const raced = await findCachedDiff(admin, base, head);
      if (raced) return { ok: true, waiting: false, diff: raced };
    }
    return fail(500, "DIFF_SAVE_FAILED", "Could not save graph diff.");
  }
  return { ok: true, waiting: false, diff: saved };
}

export async function getComparisonDiff(id: string): Promise<DiffResult> {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail(401, "UNAUTHORIZED", "Sign in required.");

  const { data: cmp } = await supabase.from("commit_comparisons").select("*").eq("id", id).maybeSingle();
  if (!cmp) return fail(404, "NOT_FOUND", "Comparison not found.");
  if (!cmp.base_snapshot_id || !cmp.head_snapshot_id) {
    return { ok: true, waiting: true, message: "Both commits must finish analysis before computing a graph diff." };
  }

  const [base, head] = await Promise.all([loadBundleByAnalysisSnapshot(cmp.base_snapshot_id), loadBundleByAnalysisSnapshot(cmp.head_snapshot_id)]);
  if (!base || !head) return fail(409, "MISSING_DATA", "Graph snapshots are not ready yet.");

  const admin = createServiceSupabaseClient();
  const cached = await findCachedDiff(admin, base, head);
  if (cached) return { ok: true, waiting: false, diff: cached };
  return saveDiff(admin, base, head);
}
