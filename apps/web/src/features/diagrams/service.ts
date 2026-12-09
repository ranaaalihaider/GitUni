import "server-only";
import type { DiagramDefinitionV1, DiagramOptions, DiagramType } from "@gituni/contracts";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { generateDiagramDefinition } from "@/lib/diagrams/generate";
import { GENERATOR_VERSION, hashDiagramOptions, normalizeDiagramOptions, type DiagramSnapshotData } from "@/lib/diagrams/types";

export interface CachedDiagramResult {
  readonly id: string;
  readonly cached: boolean;
  readonly definition: DiagramDefinitionV1;
}

async function findCachedDiagramRow(params: {
  readonly graphSnapshotId: string;
  readonly compareGraphSnapshotId: string | null;
  readonly diagramType: DiagramType;
  readonly optionsHash: string;
}) {
  const admin = createServiceSupabaseClient();
  const q = admin
    .from("diagram_definitions")
    .select("id, definition, status")
    .eq("graph_snapshot_id", params.graphSnapshotId)
    .eq("diagram_type", params.diagramType)
    .eq("options_hash", params.optionsHash)
    .eq("generator_version", GENERATOR_VERSION);
  const res = params.compareGraphSnapshotId
    ? await q.eq("compare_graph_snapshot_id", params.compareGraphSnapshotId).maybeSingle()
    : await q.is("compare_graph_snapshot_id", null).maybeSingle();
  return res.data;
}

async function insertCachedDiagramRow(params: {
  readonly userId: string;
  readonly diagramType: DiagramType;
  readonly headData: DiagramSnapshotData;
  readonly compareGraphId: string | null;
  readonly normOpts: ReturnType<typeof normalizeDiagramOptions>;
  readonly optionsHash: string;
  readonly definition: DiagramDefinitionV1;
  readonly definitionHash: string;
}): Promise<CachedDiagramResult> {
  const admin = createServiceSupabaseClient();
  const { data: saved, error } = await admin
    .from("diagram_definitions")
    .insert({
      graph_snapshot_id: params.headData.graphSnapshotId,
      compare_graph_snapshot_id: params.compareGraphId,
      diagram_type: params.diagramType,
      options: params.normOpts,
      options_hash: params.optionsHash,
      generator_version: GENERATOR_VERSION,
      status: params.definition.status,
      unavailable_code: params.definition.unavailable?.code ?? null,
      unavailable_reason: params.definition.unavailable?.reason ?? null,
      failure_reason: params.definition.failure?.message ?? null,
      definition: params.definition,
      definition_hash: params.definitionHash,
      estimated: params.definition.metadata.estimated,
      created_by: params.userId,
    })
    .select("id")
    .single();
  if (!error && saved) return { id: String(saved.id), cached: false, definition: params.definition };
  if (error?.code === "23505") {
    const raced = await findCachedDiagramRow({ graphSnapshotId: params.headData.graphSnapshotId, compareGraphSnapshotId: params.compareGraphId, diagramType: params.diagramType, optionsHash: params.optionsHash });
    if (raced) return { id: String(raced.id), cached: true, definition: raced.definition as DiagramDefinitionV1 };
  }
  throw new Error("Could not persist diagram definition.");
}

/**
 * Single canonical diagram cache + generator used by BOTH `POST /api/diagrams`
 * and `/analyses/[id]/wiki` so every view renders the exact same verified diagram.
 */
export async function getOrCreateCachedDiagram(params: {
  readonly userId: string;
  readonly diagramType: DiagramType;
  readonly headData: DiagramSnapshotData;
  readonly baseData?: DiagramSnapshotData | null;
  readonly options?: DiagramOptions;
}): Promise<CachedDiagramResult> {
  const normOpts = normalizeDiagramOptions(params.options);
  const optionsHash = hashDiagramOptions(normOpts);
  const compareGraphId = params.baseData?.graphSnapshotId ?? null;
  const existing = await findCachedDiagramRow({ graphSnapshotId: params.headData.graphSnapshotId, compareGraphSnapshotId: compareGraphId, diagramType: params.diagramType, optionsHash });
  if (existing) return { id: String(existing.id), cached: true, definition: existing.definition as DiagramDefinitionV1 };

  const { definition, definitionHash } = generateDiagramDefinition({ diagramType: params.diagramType, headData: params.headData, baseData: params.baseData ?? null, options: normOpts });
  return insertCachedDiagramRow({ userId: params.userId, diagramType: params.diagramType, headData: params.headData, compareGraphId, normOpts, optionsHash, definition, definitionHash });
}
