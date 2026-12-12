import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { ExportSecurityError, renderDiagramDot, renderDiagramMermaid, renderDiagramSvg } from "@/lib/diagrams/exporters";
import type { DiagramDefinitionV1, DiagramExportFormat } from "@gituni/contracts";

export interface SerializedExport {
  readonly body: string;
  readonly contentType: string;
  readonly ext: string;
}

export type ExportResult =
  | { readonly ok: true; readonly file: SerializedExport; readonly diagramType: string; readonly commitSha: string }
  | { readonly ok: false; readonly status: number; readonly code: string; readonly message: string };

export function serializeDiagramExport(def: DiagramDefinitionV1, format: DiagramExportFormat): SerializedExport {
  if (format === "mermaid") return { body: renderDiagramMermaid(def), contentType: "text/plain; charset=utf-8", ext: "mmd" };
  if (format === "dot") return { body: renderDiagramDot(def), contentType: "text/vnd.graphviz; charset=utf-8", ext: "dot" };
  return { body: renderDiagramSvg(def), contentType: "image/svg+xml; charset=utf-8", ext: "svg" };
}

function fail(status: number, code: string, message: string): ExportResult {
  return { ok: false, status, code, message };
}

export async function exportStoredDiagram(id: string, format: DiagramExportFormat): Promise<ExportResult> {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail(401, "UNAUTHORIZED", "Sign in required.");

  const { data: row } = await supabase.from("diagram_definitions").select("id, diagram_type, status, definition").eq("id", id).maybeSingle();
  if (!row) return fail(404, "NOT_FOUND", "Diagram definition not found.");
  if (row.status !== "available") return fail(409, "DIAGRAM_UNAVAILABLE", "Unavailable diagrams cannot be exported.");

  const def = row.definition as DiagramDefinitionV1;
  try {
    const file = serializeDiagramExport(def, format);
    const admin = createServiceSupabaseClient();
    await admin.from("diagram_exports").insert({ diagram_id: row.id, format, created_by: user.id, byte_size: Buffer.byteLength(file.body, "utf8") });
    return { ok: true, file, diagramType: String(row.diagram_type), commitSha: def.metadata.commit_sha };
  } catch (err) {
    if (err instanceof ExportSecurityError) return fail(500, err.code, err.message);
    return fail(422, "EXPORT_FAILED", err instanceof Error ? err.message : "Export failed.");
  }
}
