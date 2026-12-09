import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Alert } from "@/components/ui/Primitives";
import { SnapshotSelector } from "@/components/shell/SnapshotSelector";
import { AnalysisTabsNav } from "@/features/analysis/AnalysisTabsNav";
import { getSnapshotHeaderContext, type SnapshotHeaderContext } from "@/features/analysis/queries";
import { QualityGradeBadge } from "@/features/quality/QualityGradeBadge";
import { DeleteCommitAnalysisButton } from "@/features/analysis/DeleteCommitAnalysisButton";

function AnalysisWorkbenchHeader({ ctx }: { readonly ctx: SnapshotHeaderContext }) {
  const { snapshot, repository, siblingSnapshots, findingCount } = ctx;
  const [owner, repoName] = repository.full_name.includes("/") ? repository.full_name.split("/") : ["", repository.full_name];
  return (
    <section aria-label="Repository analysis header" className="rounded-md border border-outline-variant bg-surface-container-lowest shadow-card overflow-hidden">
      <div className="bg-surface-container px-4 py-2.5 border-b border-outline-variant flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <Link href="/repositories" className="inline-flex items-center gap-1 px-2 py-1 rounded border border-outline-variant bg-surface font-mono text-xs text-on-surface-variant hover:text-primary hover:border-primary/50 transition-colors">
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /><span>Repos</span>
          </Link>
          <div className="flex items-center gap-1 font-mono text-sm min-w-0">
            {owner ? <span className="text-on-surface-variant hidden sm:inline">{owner} /</span> : null}
            <Link href={`/repositories/${repository.id}`} className="font-bold text-on-surface hover:text-primary truncate">{repoName}</Link>
          </div>
          <QualityGradeBadge badge={ctx.qualityBadge} />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-52 sm:w-64">
            <SnapshotSelector repositoryName={repository.full_name} snapshots={siblingSnapshots} selectedId={snapshot.id} baseHref="/analyses" />
          </div>
          <DeleteCommitAnalysisButton analysisId={snapshot.id} commitSha={snapshot.commit_sha} redirectTo={`/repositories/${repository.id}`} variant="icon" />
        </div>
      </div>
      <div className="px-3 py-1.5 bg-surface-container-lowest">
        <AnalysisTabsNav snapshotId={snapshot.id} findingCount={findingCount} />
      </div>
    </section>
  );
}

export default async function AnalysisDetailLayout({ children, params }: { readonly children: React.ReactNode; readonly params: Promise<{ readonly id: string }> }) {
  const { id } = await params;
  const ctx = await getSnapshotHeaderContext(id);
  if (!ctx) notFound();

  return (
    <div className="space-y-4">
      <AnalysisWorkbenchHeader ctx={ctx} />
      {ctx.snapshot.too_small ? (
        <Alert tone="warning">
          Too small for reliable architectural assessment: fewer than 15 analyzable source files were found in this commit. Metrics are still computed accurately.
        </Alert>
      ) : null}
      <div className="min-w-0 w-full space-y-5">{children}</div>
    </div>
  );
}
