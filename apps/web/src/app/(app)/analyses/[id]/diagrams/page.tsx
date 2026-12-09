import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Primitives";
import { getSnapshotHeaderContext } from "@/features/analysis/queries";
import { loadDiagramSnapshotData } from "@/features/diagrams/queries";
import { listAllDiagramAvailabilities } from "@/lib/diagrams/availability";
import { DiagramsWorkspace } from "@/features/diagrams/DiagramsWorkspace";

export default async function AnalysisDiagramsPage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  const ctx = await getSnapshotHeaderContext(id);
  if (!ctx) notFound();

  const data = await loadDiagramSnapshotData(ctx.snapshot.id);
  if (!data) {
    return (
      <Card className="p-8 text-center space-y-2">
        <h2 className="font-title text-title-lg text-on-surface">Diagrams unavailable</h2>
        <p className="text-body-md text-on-surface-variant">
          No Module 4 dependency graph exists for this snapshot yet. Reanalyze the commit to generate architecture diagrams.
        </p>
      </Card>
    );
  }

  const availabilities = listAllDiagramAvailabilities(data);
  return (
    <DiagramsWorkspace
      analysisSnapshotId={ctx.snapshot.id}
      availabilities={availabilities}
      graphNodes={data.nodes}
      graphEdges={data.edges}
    />
  );
}
