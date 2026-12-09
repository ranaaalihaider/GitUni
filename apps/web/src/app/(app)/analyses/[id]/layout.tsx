import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Alert } from "@/components/ui/Primitives";
import { SnapshotSelector } from "@/components/shell/SnapshotSelector";
import { AnalysisTabsNav } from "@/features/analysis/AnalysisTabsNav";
import { getSnapshotHeaderContext, type SnapshotHeaderContext } from "@/features/analysis/queries";
import { QualityGradeBadge } from "@/features/quality/QualityGradeBadge";
import { DeleteCommitAnalysisButton } from "@/features/analysis/DeleteCommitAnalysisButton";

function ActiveRepoRailCard({ ctx }: { readonly ctx: SnapshotHeaderContext }) {
  const { snapshot, repository, siblingSnapshots } = ctx;
  const [owner, repoName] = repository.full_name.includes("/")
    ? repository.full_name.split("/")
    : ["", repository.full_name];

  return (
    <div className="p-3.5 rounded-lg bg-surface-container-lowest text-on-surface shadow-md flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-label text-label-sm text-on-surface-variant uppercase tracking-wider">Active Repo</span>
        <QualityGradeBadge badge={ctx.qualityBadge} />
      </div>
      {owner ? <p className="font-body text-body-sm text-on-surface-variant truncate">{owner} /</p> : null}
      <Link href={`/repositories/${repository.id}`} className="font-title text-title-md text-primary hover:underline truncate">
        {repoName}
      </Link>
      <p className="font-mono text-mono-sm text-on-surface-variant">
        {snapshot.branch} @ {snapshot.commit_sha.slice(0, 7)}
      </p>
      <SnapshotSelector
        repositoryName={repository.full_name}
        snapshots={siblingSnapshots}
        selectedId={snapshot.id}
        baseHref="/analyses"
      />
      <div className="pt-1.5">
        <DeleteCommitAnalysisButton
          analysisId={snapshot.id}
          commitSha={snapshot.commit_sha}
          redirectTo={`/repositories/${repository.id}`}
          variant="full"
        />
      </div>
    </div>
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
    <div className="flex flex-col lg:flex-row gap-6 items-start">
      <aside
        aria-label="Repository analysis navigation"
        className="w-full lg:w-64 shrink-0 rounded-lg bg-header text-on-header border border-outline-variant p-4 flex flex-col gap-5 shadow-elevated lg:sticky lg:top-20"
      >
        <div className="flex flex-col gap-3">
          <Link
            href="/repositories"
            className="inline-flex items-center gap-1.5 font-label text-label-md text-on-header/85 hover:text-header-active hover:underline"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to Repositories
          </Link>
          <ActiveRepoRailCard ctx={ctx} />
        </div>
        <AnalysisTabsNav snapshotId={ctx.snapshot.id} findingCount={ctx.findingCount} />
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
