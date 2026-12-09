import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Primitives";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getSnapshotFindings, getSnapshotHeaderContext } from "@/features/analysis/queries";
import { loadDiagramSnapshotData } from "@/features/diagrams/queries";
import { getOrCreateCachedDiagram } from "@/features/diagrams/service";
import { synthesizeArchitectureWiki } from "@/lib/wiki/synthesize";
import { renderArchMapMarkdown } from "@/lib/wiki/markdown-export";
import { ArchitectureWikiWorkspace } from "@/features/wiki/ArchitectureWikiWorkspace";

const CANONICAL_DEFAULT_OPTS = {
  detailLevel: "folder" as const,
  colorMode: "layer" as const,
  showTests: false,
  showTypeOnly: false,
  showExternal: false,
  callDepth: 2,
};

export default async function AnalysisWikiPage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const [{ data: { user } }, ctx] = await Promise.all([supabase.auth.getUser(), getSnapshotHeaderContext(id)]);
  if (!ctx || !user) notFound();

  const [data, findings] = await Promise.all([
    loadDiagramSnapshotData(ctx.snapshot.id),
    getSnapshotFindings(ctx.snapshot.id),
  ]);
  if (!data) {
    return (
      <Card className="p-8 text-center space-y-2">
        <h2 className="font-title text-title-lg text-on-surface">Architecture Wiki unavailable</h2>
        <p className="text-body-md text-on-surface-variant">Reanalyze this commit to generate the typed dependency graph and Architecture Wiki.</p>
      </Card>
    );
  }

  const wiki = synthesizeArchitectureWiki({ data, metrics: ctx.snapshot.repo_metrics, findings });
  const archMapMarkdown = renderArchMapMarkdown(wiki);
  const loadShared = async (diagramType: "layered_architecture" | "class" | "er") => {
    try {
      const res = await getOrCreateCachedDiagram({ userId: user.id, diagramType, headData: data, options: CANONICAL_DEFAULT_OPTS });
      return res.definition;
    } catch {
      return null;
    }
  };

  const [overviewDiagram, classDiagram, erDiagram] = await Promise.all([
    loadShared("layered_architecture"),
    loadShared("class"),
    loadShared("er"),
  ]);

  return (
    <ArchitectureWikiWorkspace
      snapshotId={ctx.snapshot.id}
      wiki={wiki}
      archMapMarkdown={archMapMarkdown}
      overviewDiagram={overviewDiagram}
      classDiagram={classDiagram}
      erDiagram={erDiagram}
    />
  );
}
