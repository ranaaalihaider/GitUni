import { notFound } from "next/navigation";
import { MetricsSummaryCards } from "@/features/analysis/MetricsSummaryCards";
import { MetricsWorkspace } from "@/features/analysis/MetricsWorkspace";
import { getSnapshotFilesAndSymbols, getSnapshotHeaderContext } from "@/features/analysis/queries";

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
