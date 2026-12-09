import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Primitives";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getSnapshotHeaderContext } from "@/features/analysis/queries";
import { loadDiagramSnapshotData } from "@/features/diagrams/queries";
import { warmAllDefaultDiagrams } from "@/features/diagrams/service";
import { listAllDiagramAvailabilities } from "@/lib/diagrams/availability";
import { DiagramsWorkspace } from "@/features/diagrams/DiagramsWorkspace";

const DEFAULT_DIAGRAM_OPTIONS = {
  detailLevel: "folder" as const,
  colorMode: "layer" as const,
  showTests: false,
  showTypeOnly: false,
  showExternal: false,
  callDepth: 2,
};

export default async function AnalysisDiagramsPage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const [{ data: { user } }, ctx] = await Promise.all([supabase.auth.getUser(), getSnapshotHeaderContext(id)]);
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
  const initialDiagrams = user
    ? await warmAllDefaultDiagrams({ userId: user.id, headData: data, options: DEFAULT_DIAGRAM_OPTIONS })
    : undefined;

  return (
    <DiagramsWorkspace
      analysisSnapshotId={ctx.snapshot.id}
      availabilities={availabilities}
      graphNodes={data.nodes}
      graphEdges={data.edges}
      initialDiagrams={initialDiagrams}
    />
  );
}
