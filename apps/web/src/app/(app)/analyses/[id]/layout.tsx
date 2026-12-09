import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Alert } from "@/components/ui/Primitives";
import { SnapshotSelector } from "@/components/shell/SnapshotSelector";
import { AnalysisTabsNav } from "@/features/analysis/AnalysisTabsNav";
import { getSnapshotHeaderContext, type SnapshotHeaderContext } from "@/features/analysis/queries";
import { QualityGradeBadge } from "@/features/quality/QualityGradeBadge";
import { DeleteCommitAnalysisButton } from "@/features/analysis/DeleteCommitAnalysisButton";

function ActiveRepoPanel({ ctx }: { readonly ctx: SnapshotHeaderContext }) {
  const { snapshot, repository, siblingSnapshots, findingCount } = ctx;
  const [owner, repoName] = repository.full_name.includes("/")
    ? repository.full_name.split("/")
    : ["", repository.full_name];

  return (
    <section className="rounded-md border border-outline-variant bg-surface-container-lowest overflow-hidden shadow-card">
      <div className="bg-surface-container px-4 py-3 border-b border-outline-variant flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] uppercase tracking-wider text-on-surface-variant">ACTIVE REPO</span>
          <QualityGradeBadge badge={ctx.qualityBadge} />
        </div>
        <div>
          {owner ? <p className="font-mono text-[11px] text-on-surface-variant truncate">{owner} /</p> : null}
          <Link href={`/repositories/${repository.id}`} className="font-mono text-sm font-bold text-on-surface hover:text-primary truncate block">
            {repoName}
          </Link>
          <p className="font-mono text-[11px] text-on-surface-variant mt-0.5">
            {snapshot.branch} @ {snapshot.commit_sha.slice(0, 7)}
          </p>
        </div>
        <SnapshotSelector
          repositoryName={repository.full_name}
          snapshots={siblingSnapshots}
          selectedId={snapshot.id}
          baseHref="/analyses"
        />
      </div>
      <div className="p-2.5 border-b border-outline-variant bg-surface">
        <DeleteCommitAnalysisButton
          analysisId={snapshot.id}
          commitSha={snapshot.commit_sha}
          redirectTo={`/repositories/${repository.id}`}
          variant="full"
        />
      </div>
      <div className="p-2">
        <AnalysisTabsNav snapshotId={snapshot.id} findingCount={findingCount} />
      </div>
    </section>
  );
}

export default async function AnalysisDetailLayout({
  children,
  params,
}: {
  readonly children: React.ReactNode;
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  const ctx = await getSnapshotHeaderContext(id);
  if (!ctx) notFound();

  return (
    <div className="flex flex-col lg:flex-row gap-5 items-start">
      <aside aria-label="Repository analysis navigation" className="w-full lg:w-64 shrink-0 flex flex-col gap-3 lg:sticky lg:top-16">
        <Link
          href="/repositories"
          className="inline-flex items-center gap-1.5 font-mono text-xs text-on-surface-variant hover:text-primary transition-colors px-1"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to Repositories
        </Link>
        <ActiveRepoPanel ctx={ctx} />
      </aside>
      <div className="flex-1 min-w-0 w-full space-y-5">
        {ctx.snapshot.too_small ? (
          <Alert tone="warning">
            Too small for reliable architectural assessment: fewer than 15 analyzable source files were found in this commit. Metrics are still computed accurately.
          </Alert>
        ) : null}
        {children}
      </div>
    </div>
  );
}
