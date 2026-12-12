import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { GITDIAGRAM_ENGINE_VERSION, type GitDiagramEdgeMeta } from "@/lib/diagrams/gitdiagram-engine";

function unpackStoredPayload(raw: unknown): { nodePaths: Record<string, string>; edgeEvidence: GitDiagramEdgeMeta[] } {
  if (raw && typeof raw === "object" && "__nodes" in raw) {
    const obj = raw as { __nodes?: Record<string, string>; __edges?: GitDiagramEdgeMeta[] };
    return { nodePaths: obj.__nodes ?? {}, edgeEvidence: Array.isArray(obj.__edges) ? obj.__edges : [] };
  }
  return { nodePaths: (raw && typeof raw === "object" ? raw : {}) as Record<string, string>, edgeEvidence: [] };
}

export async function resolveOwnedSnapshotId(id: string): Promise<string | null> {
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

export interface CachedGitDiagram {
  readonly mermaidCode: string;
  readonly explanation: string;
  readonly nodePaths: Record<string, string>;
  readonly edgeEvidence: GitDiagramEdgeMeta[];
  readonly model: string;
}

export async function getCachedGitDiagram(snapshotId: string): Promise<CachedGitDiagram | null> {
  const admin = createServiceSupabaseClient();
  const { data: cached } = await admin
    .from("snapshot_gitdiagrams")
    .select("mermaid_code, explanation, node_paths, model, generator_version")
    .eq("analysis_snapshot_id", snapshotId)
    .maybeSingle();
  if (!(cached && cached.generator_version === GITDIAGRAM_ENGINE_VERSION && cached.mermaid_code)) return null;
  const unpacked = unpackStoredPayload(cached.node_paths);
  return {
    mermaidCode: String(cached.mermaid_code),
    explanation: String(cached.explanation ?? ""),
    nodePaths: unpacked.nodePaths,
    edgeEvidence: unpacked.edgeEvidence,
    model: String(cached.model ?? "static-ast-engine"),
  };
}

export interface GitDiagramToStore {
  readonly mermaidCode: string;
  readonly explanation: string;
  readonly nodePaths: Readonly<Record<string, string>>;
  readonly edgeEvidence: readonly GitDiagramEdgeMeta[];
  readonly model: string;
}

export async function saveGitDiagram(snapshotId: string, result: GitDiagramToStore): Promise<void> {
  const admin = createServiceSupabaseClient();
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
}
