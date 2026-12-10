import "server-only";
import type {
  AnalysisSnapshotRecord,
  CodeSymbolRecord,
  FileMetricRecord,
  FindingRecord,
  QualityBadgeSummary,
} from "@gituni/contracts";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllPaged } from "@/lib/supabase/paginate";
import { getOrCreateQualityBadgeForSnapshot } from "@/features/quality/service";
import { getCommitMessagesForRepo } from "@/lib/repositories/commit-messages";

export interface SnapshotHeaderContext {
  readonly snapshot: AnalysisSnapshotRecord;
  readonly repository: {
    readonly id: string;
    readonly full_name: string;
    readonly html_url: string;
    readonly is_private: boolean;
  };
  readonly commitMessage: string | null;
  readonly siblingSnapshots: ReadonlyArray<{
    readonly id: string;
    readonly commitSha: string;
    readonly commitMessage: string | null;
    readonly branch: string;
    readonly createdAt: string;
  }>;
  readonly findingCount: number;
  readonly secretFindingCount: number;
  readonly qualityBadge: QualityBadgeSummary;
}

async function resolveSnapshotRow(supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>, idOrJobId: string): Promise<AnalysisSnapshotRecord | null> {
  const { data: byId } = await supabase.from("analysis_snapshots").select("*").eq("id", idOrJobId).maybeSingle();
  if (byId) return byId as AnalysisSnapshotRecord;
  const { data: byJob } = await supabase.from("analysis_snapshots").select("*").eq("job_id", idOrJobId).maybeSingle();
  return (byJob as AnalysisSnapshotRecord | null) ?? null;
}

export async function getSnapshotHeaderContext(idOrJobId: string): Promise<SnapshotHeaderContext | null> {
  const supabase = await createServerSupabaseClient();
  const snap = await resolveSnapshotRow(supabase, idOrJobId);
  if (!snap) return null;

  const [repoRes, siblingsRes, findingsCountRes, secretCountRes, qualityBadge] = await Promise.all([
    supabase.from("repositories").select("id, full_name, html_url, is_private").eq("id", snap.repository_id).single(),
    supabase.from("analysis_snapshots").select("id, commit_sha, branch, completed_at").eq("repository_id", snap.repository_id).order("completed_at", { ascending: false }).limit(20),
    supabase.from("findings").select("id", { count: "exact", head: true }).eq("snapshot_id", snap.id).neq("severity", "info"),
    supabase.from("findings").select("id", { count: "exact", head: true }).eq("snapshot_id", snap.id).eq("category", "security_secret"),
    getOrCreateQualityBadgeForSnapshot(snap),
  ]);
  if (!repoRes.data) return null;

  const siblingRows = siblingsRes.data ?? [];
  const [owner = "", ...nameParts] = String(repoRes.data.full_name).split("/");
  const commitMessages = await getCommitMessagesForRepo(
    snap.repository_id,
    [snap.commit_sha, ...siblingRows.map((s) => String(s.commit_sha))],
    { owner, name: nameParts.join("/"), branch: snap.branch },
  );
  return {
    snapshot: snap,
    repository: repoRes.data,
    commitMessage: commitMessages[snap.commit_sha] ?? null,
    siblingSnapshots: siblingRows.map((s) => ({
      id: String(s.id),
      commitSha: String(s.commit_sha),
      commitMessage: commitMessages[String(s.commit_sha)] ?? null,
      branch: String(s.branch),
      createdAt: String(s.completed_at),
    })),
    findingCount: findingsCountRes.count ?? 0,
    secretFindingCount: secretCountRes.count ?? 0,
    qualityBadge,
  };
}

export async function getSnapshotFilesAndSymbols(snapshotId: string): Promise<{
  readonly files: readonly FileMetricRecord[];
  readonly symbols: readonly CodeSymbolRecord[];
}> {
  const supabase = await createServerSupabaseClient();
  const [files, symbols] = await Promise.all([
    fetchAllPaged<FileMetricRecord>((from, to) =>
      supabase.from("file_metrics").select("*").eq("snapshot_id", snapshotId).order("path", { ascending: true }).range(from, to)
    ),
    fetchAllPaged<CodeSymbolRecord>((from, to) =>
      supabase.from("code_symbols").select("*").eq("snapshot_id", snapshotId).order("id", { ascending: true }).range(from, to)
    ),
  ]);
  return { files, symbols };
}

export async function getSnapshotFindings(snapshotId: string): Promise<readonly FindingRecord[]> {
  const supabase = await createServerSupabaseClient();
  return fetchAllPaged<FindingRecord>((from, to) =>
    supabase.from("findings").select("*").eq("snapshot_id", snapshotId).order("id", { ascending: true }).range(from, to)
  );
}
