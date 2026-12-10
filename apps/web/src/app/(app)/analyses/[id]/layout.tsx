import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FolderGit2, GitCommit } from "lucide-react";
import { Alert } from "@/components/ui/Primitives";
import { SnapshotSelector } from "@/components/shell/SnapshotSelector";
import { AnalysisTabsNav } from "@/features/analysis/AnalysisTabsNav";
import { getSnapshotHeaderContext, type SnapshotHeaderContext } from "@/features/analysis/queries";
import { QualityGradeBadge } from "@/features/quality/QualityGradeBadge";
import { DeleteCommitAnalysisButton } from "@/features/analysis/DeleteCommitAnalysisButton";
import { CompareCommitTrigger } from "@/features/analysis/CompareCommitTrigger";

function AnalysisCompactBar({ ctx }: { readonly ctx: SnapshotHeaderContext }) {
  const { snapshot, repository, siblingSnapshots, findingCount, secretFindingCount } = ctx;
  const [owner, ...rest] = repository.full_name.split("/");
  const repoName = rest.join("/") || repository.full_name;
  return (
    <section className="rounded-xl border border-outline-variant bg-surface-container-lowest shadow-card">
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <Link
            href="/repositories"
            title="Back to Repositories"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface text-on-surface-variant hover:text-on-surface hover:border-primary/40 font-mono text-xs transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Repos</span>
          </Link>
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
              <FolderGit2 className="w-4 h-4" aria-hidden="true" />
            </span>
            <Link href={`/repositories/${repository.id}`} className="font-mono text-sm font-bold text-on-surface hover:text-primary truncate max-w-[260px] transition-colors">
              {rest.length > 0 ? <span className="text-on-surface-variant font-normal">{owner}/</span> : null}
              {repoName}
            </Link>
          </div>
          <QualityGradeBadge badge={ctx.qualityBadge} />
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <CompareCommitTrigger repositoryId={repository.id} currentCommitSha={snapshot.commit_sha} currentBranch={snapshot.branch} siblingSnapshots={siblingSnapshots} />
          <div className="w-64 sm:w-80">
            <SnapshotSelector repositoryName={repository.full_name} snapshots={siblingSnapshots} selectedId={snapshot.id} baseHref="/analyses" />
          </div>
          <DeleteCommitAnalysisButton analysisId={snapshot.id} commitSha={snapshot.commit_sha} redirectTo={`/repositories/${repository.id}`} variant="icon" />
        </div>
      </div>
      {ctx.commitMessage ? (
        <div className="px-4 pb-2.5 -mt-1 flex items-center gap-1.5 text-xs text-on-surface-variant min-w-0">
          <GitCommit className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
          <span className="font-mono font-semibold text-on-surface shrink-0">{snapshot.commit_sha.slice(0, 7)}</span>
          <span className="text-outline shrink-0">·</span>
          <p className="truncate text-on-surface-variant" title={ctx.commitMessage}>{ctx.commitMessage}</p>
        </div>
      ) : null}
      <div className="px-4 py-2.5 bg-surface/75 border-t border-outline-variant/85 rounded-b-xl">
        <AnalysisTabsNav snapshotId={snapshot.id} findingCount={findingCount} secretFindingCount={secretFindingCount} />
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
      <AnalysisCompactBar ctx={ctx} />
      {ctx.snapshot.too_small ? (
        <Alert tone="warning">
          Too small for reliable architectural assessment: fewer than 15 analyzable source files were found in this commit. Metrics are still computed accurately.
        </Alert>
      ) : null}
      <div className="min-w-0 w-full space-y-4">{children}</div>
    </div>
  );
}
