import Link from "next/link";
import { EmptyState } from "@/components/shell/PageState";
import { Badge, Card } from "@/components/ui/Primitives";
import { listUserComparisons } from "@/features/repositories/queries";

export default async function ComparePage() {
  const comparisons = await listUserComparisons();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-headline text-headline-md text-on-surface">Commit Comparisons</h1>
        <p className="font-body text-body-md text-on-surface-variant">
          Compare architecture diagrams, layer violations, cycles, and static metrics across any two analyzed commits.
        </p>
      </div>
      {comparisons.length === 0 ? (
        <EmptyState
          title="No commit comparisons queued yet"
          description="Open any imported repository to choose two commits and queue a comparison pair."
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
