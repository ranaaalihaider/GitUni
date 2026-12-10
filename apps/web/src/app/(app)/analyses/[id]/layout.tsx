import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, KeyRound } from "lucide-react";
import { Alert } from "@/components/ui/Primitives";
import { SnapshotSelector } from "@/components/shell/SnapshotSelector";
import { AnalysisTabsNav } from "@/features/analysis/AnalysisTabsNav";
import { getSnapshotHeaderContext, type SnapshotHeaderContext } from "@/features/analysis/queries";
import { QualityGradeBadge } from "@/features/quality/QualityGradeBadge";
import { DeleteCommitAnalysisButton } from "@/features/analysis/DeleteCommitAnalysisButton";
import { CompareCommitTrigger } from "@/features/analysis/CompareCommitTrigger";

function AnalysisCompactBar({ ctx }: { readonly ctx: SnapshotHeaderContext }) {
  const { snapshot, repository, siblingSnapshots, findingCount, secretFindingCount } = ctx;
  const repoName = repository.full_name.split("/").pop() ?? repository.full_name;
  return (
    <div className="pb-3 border-b border-outline-variant flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <Link href="/repositories" title="Back to Repositories" className="inline-flex items-center gap-1 text-on-surface-variant hover:text-primary font-mono text-xs transition-colors">
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
        <Link href={`/repositories/${repository.id}`} className="font-mono text-sm font-bold text-on-surface hover:text-primary truncate max-w-[200px]">
          {repoName}
        </Link>
        <QualityGradeBadge badge={ctx.qualityBadge} />
        {secretFindingCount > 0 ? (
          <Link
            href={`/analyses/${snapshot.id}/findings?category=security_secret`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-error text-on-error text-label-sm font-semibold shadow-sm hover:opacity-90 transition-opacity"
            title="Exposed API keys, credentials, or committed .env variables detected"
          >
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            {secretFindingCount} {secretFindingCount === 1 ? "Secret Exposed" : "Secrets Exposed"}
          </Link>
        ) : null}
        <span className="hidden md:inline text-outline-variant">|</span>
        <AnalysisTabsNav snapshotId={snapshot.id} findingCount={findingCount} />
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <CompareCommitTrigger repositoryId={repository.id} currentCommitSha={snapshot.commit_sha} currentBranch={snapshot.branch} siblingSnapshots={siblingSnapshots} />
        <div className="w-48">
          <SnapshotSelector repositoryName={repository.full_name} snapshots={siblingSnapshots} selectedId={snapshot.id} baseHref="/analyses" />
        </div>
        <DeleteCommitAnalysisButton analysisId={snapshot.id} commitSha={snapshot.commit_sha} redirectTo={`/repositories/${repository.id}`} variant="icon" />
      </div>
    </div>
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
