import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert, Card } from "@/components/ui/Primitives";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { loadDiagramSnapshotData } from "@/features/diagrams/queries";
import { listAllDiagramAvailabilities } from "@/lib/diagrams/availability";
import { getCommitMessagesForRepo } from "@/lib/repositories/commit-messages";
import { ComparisonWorkspace } from "@/features/diagrams/ComparisonWorkspace";

async function resolveMissingSnapshots(cmp: {
  readonly id: string;
  readonly repository_id: string;
  readonly base_commit_sha: string;
  readonly head_commit_sha: string;
  readonly base_snapshot_id: string | null;
  readonly head_snapshot_id: string | null;
}) {
  let baseId = cmp.base_snapshot_id;
  let headId = cmp.head_snapshot_id;
  if (baseId && headId) return { baseId, headId };
  const admin = createServiceSupabaseClient();
  const { data: snaps } = await admin
    .from("analysis_snapshots")
    .select("id, commit_sha")
    .eq("repository_id", cmp.repository_id)
    .in("commit_sha", [cmp.base_commit_sha, cmp.head_commit_sha])
    .order("created_at", { ascending: false });
  for (const s of snaps ?? []) {
    if (!baseId && s.commit_sha === cmp.base_commit_sha) baseId = String(s.id);
    if (!headId && s.commit_sha === cmp.head_commit_sha) headId = String(s.id);
  }
  if (baseId !== cmp.base_snapshot_id || headId !== cmp.head_snapshot_id) {
    await admin
      .from("commit_comparisons")
      .update({ base_snapshot_id: baseId, head_snapshot_id: headId, status: baseId && headId ? "ready" : "waiting_for_analysis" })
      .eq("id", cmp.id);
  }
  return { baseId, headId };
}

function WaitingComparisonCard({ baseSha, headSha, repoId }: { readonly baseSha: string; readonly headSha: string; readonly repoId: string }) {
  return (
    <Card className="p-8 space-y-3">
      <h1 className="font-title text-title-lg text-on-surface">Comparison waiting for analysis</h1>
      <Alert tone="info">Both commits ({baseSha.slice(0, 7)} and {headSha.slice(0, 7)}) must complete analysis before comparison diagrams can be displayed.</Alert>
      <Link href={`/repositories/${repoId}`} className="text-label-md text-secondary hover:underline">View repository jobs</Link>
    </Card>
  );
}

export default async function CompareDetailPage({ params }: { readonly params: Promise<{ readonly id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: cmp } = await supabase.from("commit_comparisons").select("*, repositories!inner(full_name)").eq("id", id).maybeSingle();
  if (!cmp) notFound();
  const repoRow = Array.isArray(cmp.repositories) ? cmp.repositories[0] : cmp.repositories;
  const repoName = String(repoRow?.full_name ?? "Repository");

  const { baseId, headId } = await resolveMissingSnapshots({
    id: String(cmp.id),
    repository_id: String(cmp.repository_id),
    base_commit_sha: String(cmp.base_commit_sha),
    head_commit_sha: String(cmp.head_commit_sha),
    base_snapshot_id: cmp.base_snapshot_id ? String(cmp.base_snapshot_id) : null,
    head_snapshot_id: cmp.head_snapshot_id ? String(cmp.head_snapshot_id) : null,
  });
  if (!baseId || !headId) {
    return <WaitingComparisonCard baseSha={String(cmp.base_commit_sha)} headSha={String(cmp.head_commit_sha)} repoId={String(cmp.repository_id)} />;
  }
  const [owner = "", ...nameParts] = repoName.split("/");
  const [baseData, headData, commitMessages] = await Promise.all([
    loadDiagramSnapshotData(baseId),
    loadDiagramSnapshotData(headId),
    getCommitMessagesForRepo(String(cmp.repository_id), [String(cmp.base_commit_sha), String(cmp.head_commit_sha)], { owner, name: nameParts.join("/") }),
  ]);
  if (!baseData || !headData) return <Card className="p-8 text-center text-body-md text-on-surface-variant">Graph snapshot data is not available for this comparison pair yet.</Card>;

  return (
    <ComparisonWorkspace
      comparisonId={String(cmp.id)} repositoryId={String(cmp.repository_id)} repositoryName={repoName}
      baseSnapshotId={baseId} headSnapshotId={headId}
      baseSha={String(cmp.base_commit_sha)} headSha={String(cmp.head_commit_sha)}
      baseCommitMessage={commitMessages[String(cmp.base_commit_sha)] ?? null}
      headCommitMessage={commitMessages[String(cmp.head_commit_sha)] ?? null}
      availabilities={listAllDiagramAvailabilities(headData)}
      baseNodes={baseData.nodes} baseEdges={baseData.edges}
      headNodes={headData.nodes} headEdges={headData.edges}
    />
  );
}
