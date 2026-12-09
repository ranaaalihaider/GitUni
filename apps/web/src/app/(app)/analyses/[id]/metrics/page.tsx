import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Primitives";
import { MetricsSummaryCards } from "@/features/analysis/MetricsSummaryCards";
import { MetricsWorkspace } from "@/features/analysis/MetricsWorkspace";
import { getSnapshotFilesAndSymbols, getSnapshotHeaderContext } from "@/features/analysis/queries";
import { QualityGradeBadge } from "@/features/quality/QualityGradeBadge";

export default async function AnalysisMetricsPage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  const ctx = await getSnapshotHeaderContext(id);
  if (!ctx) notFound();

  const { files, symbols } = await getSnapshotFilesAndSymbols(ctx.snapshot.id);

  return (
    <div className="space-y-6">
      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-title-lg text-on-surface">Static Analysis &amp; Quality Rating</h1>
          <p className="text-body-sm text-on-surface-variant">
            Click the quality verdict badge to inspect the 10-parameter weighted benchmark table and AI summary.
          </p>
        </div>
        <QualityGradeBadge badge={ctx.qualityBadge} size="md" />
      </Card>
      <MetricsSummaryCards
        metrics={ctx.snapshot.repo_metrics}
        analyzedFiles={ctx.snapshot.analyzed_file_count}
        skippedFiles={ctx.snapshot.skipped_file_count}
        parseFailures={ctx.snapshot.parse_failure_count}
      />
      <MetricsWorkspace snapshotId={ctx.snapshot.id} files={files} symbols={symbols} />
    </div>
  );
}
