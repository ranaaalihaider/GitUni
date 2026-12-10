import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { loadDiagramSnapshotData } from "@/features/diagrams/queries";
import { generateGitDiagramSystemArchitecture, GITDIAGRAM_ENGINE_VERSION } from "@/lib/diagrams/gitdiagram-engine";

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

async function handleGitDiagramRequest(id: string, forceRegenerate: boolean) {
  const snapshotId = await resolveOwnedSnapshotId(id);
  if (!snapshotId) return NextResponse.json({ code: "NOT_FOUND", message: "Snapshot not found or unauthorized." }, { status: 404 });

  const admin = createServiceSupabaseClient();
  if (!forceRegenerate) {
    const { data: cached } = await admin
      .from("snapshot_gitdiagrams")
      .select("mermaid_code, explanation, node_paths, model, generator_version")
      .eq("analysis_snapshot_id", snapshotId)
      .maybeSingle();
    if (cached && cached.generator_version === GITDIAGRAM_ENGINE_VERSION && cached.mermaid_code) {
      return NextResponse.json({
        mermaidCode: String(cached.mermaid_code),
        explanation: String(cached.explanation ?? ""),
        nodePaths: (cached.node_paths ?? {}) as Record<string, string>,
        model: String(cached.model ?? "cached"),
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
      node_paths: result.nodePaths,
      model: result.model,
      generator_version: GITDIAGRAM_ENGINE_VERSION,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "analysis_snapshot_id" }
  );

  return NextResponse.json({ ...result, cached: false });
}

export async function GET(_request: NextRequest, context: { readonly params: Promise<{ readonly id: string }> }) {
  const { id } = await context.params;
  return handleGitDiagramRequest(id, false);
}

export async function POST(request: NextRequest, context: { readonly params: Promise<{ readonly id: string }> }) {
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { regenerate?: boolean };
  return handleGitDiagramRequest(id, Boolean(body.regenerate));
}
