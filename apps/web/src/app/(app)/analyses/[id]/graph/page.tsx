import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Primitives";
import { getSnapshotHeaderContext } from "@/features/analysis/queries";
import { getGraphWorkspaceData } from "@/features/graph/queries";
import { GraphExplorerWorkspace } from "@/features/graph/GraphExplorerWorkspace";

export default async function AnalysisGraphPage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  const ctx = await getSnapshotHeaderContext(id);
  if (!ctx) notFound();

  const graphData = await getGraphWorkspaceData(ctx.snapshot.id);
  if (!graphData) {
    return (
      <Card className="p-8 text-center space-y-2">
        <h2 className="font-title text-title-lg text-on-surface">Dependency graph not available</h2>
        <p className="text-body-md text-on-surface-variant">
          This snapshot predates Module 4 graph construction. Reanalyze the commit to generate the typed dependency graph.
        </p>
      </Card>
    );
  }

  return (
    <GraphExplorerWorkspace
      analysisSnapshotId={ctx.snapshot.id}
      graphSnapshot={graphData.graphSnapshot}
      nodes={graphData.nodes}
      edges={graphData.edges}
      unresolved={graphData.unresolved}
      cycles={graphData.cycles}
    />
  );
}
