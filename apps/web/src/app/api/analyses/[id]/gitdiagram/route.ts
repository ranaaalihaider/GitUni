import { readGuestDiagram } from "@/lib/public-analysis/diagram-token";
import { NextRequest, NextResponse } from "next/server";
import { loadDiagramSnapshotData } from "@/lib/diagrams/queries";
import { generateGitDiagramSystemArchitecture } from "@/lib/diagrams/gitdiagram-engine";
import { generateGitDiagramComparisonOverlay } from "@/lib/diagrams/gitdiagram-overlay";
import { getPublicAnalysis, isPublicSnapshotId } from "@/lib/public-analysis/store";
import { getCachedGitDiagram, resolveOwnedSnapshotId, saveGitDiagram } from "@/lib/analysis/gitdiagram-route-service";

async function handlePublicGitDiagram(id: string, forceRegenerate: boolean, diagramToken?: string) {
  const pub = getPublicAnalysis(id);
  const data = pub?.diagramData ?? readGuestDiagram(id, diagramToken);
  if (!data) return NextResponse.json({ code: "NOT_FOUND", message: "Temporary public analysis expired. Re-run analysis." }, { status: 404 });
  if (!forceRegenerate && pub?.gitDiagram) {
    return NextResponse.json({ ...pub.gitDiagram, cached: true });
  }
  const result = await generateGitDiagramSystemArchitecture(data);
  if (pub) pub.gitDiagram = {
    mermaidCode: result.mermaidCode,
    explanation: result.explanation,
    nodePaths: result.nodePaths,
    edgeEvidence: result.edgeEvidence,
    model: result.model,
  };
  return NextResponse.json({ ...result, cached: false });
}

async function handleGitDiagramRequest(id: string, forceRegenerate: boolean, compareId?: string | null) {
  if (isPublicSnapshotId(id)) return handlePublicGitDiagram(id, forceRegenerate);
  const snapshotId = await resolveOwnedSnapshotId(id);
  if (!snapshotId) return NextResponse.json({ code: "NOT_FOUND", message: "Snapshot not found or unauthorized." }, { status: 404 });

  if (compareId) {
    const baseSnapshotId = await resolveOwnedSnapshotId(compareId);
    if (!baseSnapshotId) return NextResponse.json({ code: "NOT_FOUND", message: "Base snapshot not found." }, { status: 404 });
    const [baseData, headData] = await Promise.all([loadDiagramSnapshotData(baseSnapshotId), loadDiagramSnapshotData(snapshotId)]);
    if (!baseData || !headData) return NextResponse.json({ code: "NOT_FOUND", message: "Comparison graph data unavailable." }, { status: 404 });
    return NextResponse.json({ ...generateGitDiagramComparisonOverlay(baseData, headData), cached: false });
  }

  if (!forceRegenerate) {
    const cached = await getCachedGitDiagram(snapshotId);
    if (cached) return NextResponse.json({ ...cached, cached: true });
  }

  const data = await loadDiagramSnapshotData(snapshotId);
  if (!data) return NextResponse.json({ code: "NOT_FOUND", message: "Graph data unavailable." }, { status: 404 });

  const result = await generateGitDiagramSystemArchitecture(data);
  await saveGitDiagram(snapshotId, result);

  return NextResponse.json({ ...result, cached: false });
}

export async function GET(request: NextRequest, context: { readonly params: Promise<{ readonly id: string }> }) {
  const { id } = await context.params;
  const compareId = request.nextUrl.searchParams.get("compareId");
  return handleGitDiagramRequest(id, false, compareId);
}

export async function POST(request: NextRequest, context: { readonly params: Promise<{ readonly id: string }> }) {
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { regenerate?: boolean; compareId?: string | null; diagramToken?: string };
  if (isPublicSnapshotId(id)) return handlePublicGitDiagram(id, Boolean(body.regenerate), body.diagramToken);
  return handleGitDiagramRequest(id, Boolean(body.regenerate), body.compareId);
}
