import Link from "next/link";
import { EmptyState } from "@/components/shell/PageState";
import { Badge, Card } from "@/components/ui/Primitives";
import { listUserComparisons } from "@/features/repositories/queries";
import { getVerifiedUser } from "@/lib/supabase/server";
import { getCommitMessagesBatch } from "@/lib/repositories/commit-messages";
import { QuickComparePicker, type ComparableRepoItem } from "@/features/diagrams/QuickComparePicker";

async function listComparableRepos(): Promise<{
  readonly repos: ComparableRepoItem[];
  readonly msgMap: Readonly<Record<string, string>>;
}> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return { repos: [], msgMap: {} };
  const { data: repos } = await supabase
    .from("repositories")
    .select("id, owner_login, name, full_name, default_branch")
    .is("archived_at", null)
    .eq("validation_status", "accepted")
    .order("updated_at", { ascending: false });
  if (!repos?.length) return { repos: [], msgMap: {} };

  const { data: snaps } = await supabase
    .from("analysis_snapshots")
    .select("repository_id, commit_sha, branch, completed_at")
    .in("repository_id", repos.map((r) => r.id))
    .order("completed_at", { ascending: false });

  const repoMeta = new Map(repos.map((r) => [String(r.id), { owner: String(r.owner_login), name: String(r.name) }]));
  const targets = (snaps ?? []).flatMap((s) => {
    const meta = repoMeta.get(String(s.repository_id));
    return meta ? [{ repositoryId: String(s.repository_id), owner: meta.owner, name: meta.name, sha: String(s.commit_sha), branch: String(s.branch) }] : [];
  });
  const msgMap = await getCommitMessagesBatch(targets);

  const byRepo = new Map<string, Array<{ commitSha: string; commitMessage: string | null; branch: string; completedAt: string }>>();
  for (const s of snaps ?? []) {
    const rid = String(s.repository_id);
    const sha = String(s.commit_sha);
    const list = byRepo.get(rid) ?? [];
    if (!list.some((x) => x.commitSha === sha)) {
      list.push({ commitSha: sha, commitMessage: msgMap[`${rid}:${sha}`] ?? null, branch: String(s.branch), completedAt: String(s.completed_at ?? "") });
    }
    byRepo.set(rid, list);
  }
  return {
    msgMap,
    repos: repos.map((r) => ({
      id: String(r.id),
      fullName: String(r.full_name),
      defaultBranch: String(r.default_branch ?? "main"),
      commits: byRepo.get(String(r.id)) ?? [],
    })),
  };
}

function SavedComparisonCard({ c, baseMsg, headMsg }: { readonly c: Awaited<ReturnType<typeof listUserComparisons>>[number]; readonly baseMsg?: string; readonly headMsg?: string }) {
  const pairTitle = `${baseMsg ?? c.base_commit_sha.slice(0, 7)} → ${headMsg ?? c.head_commit_sha.slice(0, 7)}`;
  return (
    <Card interactive className="p-5 flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1 min-w-0 flex-1">
        <p className="font-mono text-title-md text-on-surface">{c.base_commit_sha.slice(0, 7)} → {c.head_commit_sha.slice(0, 7)}</p>
        {baseMsg || headMsg ? <p className="text-xs text-on-surface-variant truncate" title={pairTitle}>{pairTitle}</p> : null}
        <p className="text-body-sm text-on-surface-variant">Created {c.created_at.slice(0, 10)}</p>
      </div>
      <div className="flex items-center gap-2.5 shrink-0">
        <Badge tone={c.status === "ready" ? "success" : "neutral"}>{c.status}</Badge>
        <Link href={`/compare/${c.id}`} className="inline-flex items-center h-9 px-3.5 rounded-lg bg-primary text-on-primary shadow-btn-primary text-label-md hover:bg-[#15692d] transition-colors">Open comparison</Link>
        <Link href={`/repositories/${c.repository_id}`} className="inline-flex items-center h-9 px-3 rounded-lg border border-outline-variant bg-surface-container-lowest shadow-sm font-label text-label-md text-on-surface hover:bg-surface-container transition-colors">Repository</Link>
      </div>
    </Card>
  );
}

export default async function ComparePage() {
  const [comparisons, { repos: comparableRepos, msgMap }] = await Promise.all([listUserComparisons(), listComparableRepos()]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-headline text-headline-md text-on-surface">Commit Comparisons</h1>
        <p className="font-body text-body-md text-on-surface-variant">
          Compare architecture diagrams side-by-side or with Green/Red Overlay Diff across any two analyzed commits.
        </p>
      </div>
      <QuickComparePicker repos={comparableRepos} />
      {comparisons.length === 0 ? (
        <EmptyState
          title="No commit comparisons saved yet"
          description="Select two analyzed commits above or open any imported repository to analyze a second commit."
          actionLabel="Go to Repositories"
          actionHref="/repositories"
        />
      ) : (
        <div className="space-y-3">
          {comparisons.map((c) => (
            <SavedComparisonCard
              key={c.id}
              c={c}
              baseMsg={msgMap[`${c.repository_id}:${c.base_commit_sha}`]}
              headMsg={msgMap[`${c.repository_id}:${c.head_commit_sha}`]}
            />
          ))}
        </div>
      )}
    </div>
  );
}
