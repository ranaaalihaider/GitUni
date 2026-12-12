import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicAnalysis, isPublicSnapshotId } from "@/lib/public-analysis/store";

export interface EvidenceAccess {
  readonly userId: string | null;
  readonly commitSha: string;
  readonly isPrivate: boolean;
  readonly owner: string;
  readonly repo: string;
}

export type EvidenceAuthResult =
  | { readonly ok: true; readonly access: EvidenceAccess }
  | { readonly ok: false; readonly status: number; readonly code: string; readonly message: string };

const NOT_IN_SNAPSHOT = {
  ok: false,
  status: 404,
  code: "FILE_NOT_IN_SNAPSHOT",
  message: "Requested file is not part of this analysis snapshot.",
} as const;

function authorizePublic(snapshotId: string, filePath: string): EvidenceAuthResult {
  const pub = getPublicAnalysis(snapshotId);
  if (!pub) {
    return { ok: false, status: 404, code: "NOT_FOUND", message: "Temporary public analysis session expired. Re-run analysis to view live code." };
  }
  if (!pub.allowedEvidencePaths.has(filePath)) return NOT_IN_SNAPSHOT;
  return { ok: true, access: { userId: null, commitSha: pub.meta.commitSha, isPrivate: false, owner: pub.meta.owner, repo: pub.meta.name } };
}

export async function authorizeSnapshotFile(snapshotId: string, filePath: string): Promise<EvidenceAuthResult> {
  if (isPublicSnapshotId(snapshotId)) return authorizePublic(snapshotId, filePath);

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, status: 401, code: "UNAUTHORIZED", message: "Authentication required." };

  const { data: snap } = await supabase
    .from("analysis_snapshots")
    .select("id, commit_sha, is_private, repositories!inner(owner_login, name)")
    .eq("id", snapshotId)
    .maybeSingle();
  if (!snap) return { ok: false, status: 404, code: "NOT_FOUND", message: "Analysis snapshot not found." };

  const [{ data: metricRow }, { data: findingRow }, { data: schemaRow }] = await Promise.all([
    supabase.from("file_metrics").select("path").eq("snapshot_id", snapshotId).eq("path", filePath).maybeSingle(),
    supabase.from("findings").select("path").eq("snapshot_id", snapshotId).eq("path", filePath).limit(1).maybeSingle(),
    supabase.from("schema_entities").select("source_path").eq("snapshot_id", snapshotId).eq("source_path", filePath).limit(1).maybeSingle(),
  ]);
  if (!metricRow && !findingRow && !schemaRow) return NOT_IN_SNAPSHOT;

  const repoInfo = Array.isArray(snap.repositories) ? snap.repositories[0] : snap.repositories;
  return {
    ok: true,
    access: {
      userId: user.id,
      commitSha: String(snap.commit_sha),
      isPrivate: Boolean(snap.is_private),
      owner: String(repoInfo?.owner_login ?? ""),
      repo: String(repoInfo?.name ?? ""),
    },
  };
}
