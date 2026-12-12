import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { loadDiagramSnapshotData } from "@/features/diagrams/queries";
import { generateGitDiagramSystemArchitecture, GITDIAGRAM_ENGINE_VERSION, type GitDiagramEdgeMeta } from "@/lib/diagrams/gitdiagram-engine";
import { generateGitDiagramComparisonOverlay } from "@/lib/diagrams/gitdiagram-overlay";
import { getPublicAnalysis, isPublicSnapshotId } from "@/lib/public-analysis/store";

function unpackStoredPayload(raw: unknown): { nodePaths: Record<string, string>; edgeEvidence: GitDiagramEdgeMeta[] } {
  if (raw && typeof raw === "object" && "__nodes" in raw) {
    const obj = raw as { __nodes?: Record<string, string>; __edges?: GitDiagramEdgeMeta[] };
    return { nodePaths: obj.__nodes ?? {}, edgeEvidence: Array.isArray(obj.__edges) ? obj.__edges : [] };
  }
  return { nodePaths: (raw && typeof raw === "object" ? raw : {}) as Record<string, string>, edgeEvidence: [] };
}

async function resolveOwnedSnapshotId(id: string): Promise<string | null> {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: snap } = await supabase
    .from("analysis_snapshots")
    .select("id")
    .or(`id.eq.${id},job_id.eq.${id}`)
    .maybeSingle();
  return snap ? String(snap.id) : null;
}

async function handlePublicGitDiagram(id: string, forceRegenerate: boolean) {
  const pub = getPublicAnalysis(id);
  if (!pub) return NextResponse.json({ code: "NOT_FOUND", message: "Temporary public analysis expired. Re-run analysis." }, { status: 404 });
  if (!forceRegenerate && pub.gitDiagram) {
    return NextResponse.json({ ...pub.gitDiagram, cached: true });
  }
  const result = await generateGitDiagramSystemArchitecture(pub.diagramData);
  pub.gitDiagram = {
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

  const admin = createServiceSupabaseClient();
  if (!forceRegenerate) {
    const { data: cached } = await admin
      .from("snapshot_gitdiagrams")
      .select("mermaid_code, explanation, node_paths, model, generator_version")
      .eq("analysis_snapshot_id", snapshotId)
      .maybeSingle();
    if (cached && cached.generator_version === GITDIAGRAM_ENGINE_VERSION && cached.mermaid_code) {
      const unpacked = unpackStoredPayload(cached.node_paths);
      return NextResponse.json({
        mermaidCode: String(cached.mermaid_code),
        explanation: String(cached.explanation ?? ""),
        nodePaths: unpacked.nodePaths,
        edgeEvidence: unpacked.edgeEvidence,
        model: String(cached.model ?? "static-ast-engine"),
        cached: true,
      });
    }
  }

  const data = await loadDiagramSnapshotData(snapshotId);
  if (!data) return NextResponse.json({ code: "NOT_FOUND", message: "Graph data unavailable." }, { status: 404 });

  const result = await generateGitDiagramSystemArchitecture(data);
  await admin.from("snapshot_gitdiagrams").upsert(
    {
      analysis_snapshot_id: snapshotId,
      mermaid_code: result.mermaidCode,
      explanation: result.explanation,
      node_paths: { __nodes: result.nodePaths, __edges: result.edgeEvidence },
      model: result.model,
      generator_version: GITDIAGRAM_ENGINE_VERSION,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "analysis_snapshot_id" }
  );

  return NextResponse.json({ ...result, cached: false });
}

export async function GET(request: NextRequest, context: { readonly params: Promise<{ readonly id: string }> }) {
  const { id } = await context.params;
  const compareId = request.nextUrl.searchParams.get("compareId");
  return handleGitDiagramRequest(id, false, compareId);
}

export async function POST(request: NextRequest, context: { readonly params: Promise<{ readonly id: string }> }) {
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { regenerate?: boolean; compareId?: string | null };
  return handleGitDiagramRequest(id, Boolean(body.regenerate), body.compareId);
}
