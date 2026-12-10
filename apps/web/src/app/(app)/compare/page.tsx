import Link from "next/link";
import { EmptyState } from "@/components/shell/PageState";
import { Badge, Card } from "@/components/ui/Primitives";
import { listUserComparisons } from "@/features/repositories/queries";
import { getVerifiedUser } from "@/lib/supabase/server";
import { QuickComparePicker, type ComparableRepoItem } from "@/features/diagrams/QuickComparePicker";

async function listComparableRepos(): Promise<ComparableRepoItem[]> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return [];
  const { data: repos } = await supabase
    .from("repositories")
    .select("id, full_name, default_branch")
    .is("archived_at", null)
    .eq("validation_status", "accepted")
    .order("updated_at", { ascending: false });
  if (!repos?.length) return [];

  const { data: snaps } = await supabase
    .from("analysis_snapshots")
    .select("repository_id, commit_sha, branch, completed_at")
    .in("repository_id", repos.map((r) => r.id))
    .order("completed_at", { ascending: false });

  const byRepo = new Map<string, Array<{ commitSha: string; branch: string; completedAt: string }>>();
  for (const s of snaps ?? []) {
    const rid = String(s.repository_id);
    const list = byRepo.get(rid) ?? [];
    if (!list.some((x) => x.commitSha === s.commit_sha)) {
      list.push({ commitSha: String(s.commit_sha), branch: String(s.branch), completedAt: String(s.completed_at ?? "") });
    }
    byRepo.set(rid, list);
  }
  return repos.map((r) => ({
    id: String(r.id),
    fullName: String(r.full_name),
    defaultBranch: String(r.default_branch ?? "main"),
    commits: byRepo.get(String(r.id)) ?? [],
  }));
}

export default async function ComparePage() {
  const [comparisons, comparableRepos] = await Promise.all([listUserComparisons(), listComparableRepos()]);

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
            <Card key={c.id} interactive className="p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="font-mono text-title-md text-on-surface">
                  {c.base_commit_sha.slice(0, 7)} → {c.head_commit_sha.slice(0, 7)}
                </p>
                <p className="text-body-sm text-on-surface-variant">Created {c.created_at.slice(0, 10)}</p>
              </div>
              <div className="flex items-center gap-2.5">
                <Badge tone={c.status === "ready" ? "success" : "neutral"}>{c.status}</Badge>
                <Link href={`/compare/${c.id}`} className="inline-flex items-center h-9 px-3.5 rounded-lg bg-primary text-on-primary shadow-btn-primary text-label-md hover:bg-[#15692d] transition-colors">
                  Open comparison
                </Link>
                <Link href={`/repositories/${c.repository_id}`} className="inline-flex items-center h-9 px-3 rounded-lg border border-outline-variant bg-surface-container-lowest shadow-sm font-label text-label-md text-on-surface hover:bg-surface-container transition-colors">
                  Repository
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
