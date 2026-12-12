import { NextRequest, NextResponse } from "next/server";
import type { DiagramDefinitionV1, DiagramExportFormat } from "@gituni/contracts";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { ExportSecurityError, renderDiagramDot, renderDiagramMermaid, renderDiagramSvg } from "@/lib/diagrams/exporters";
import { getPublicDiagram, isPublicDiagramId } from "@/lib/public-analysis/store";

const FORMATS = new Set<DiagramExportFormat>(["svg", "mermaid", "dot", "png"]);

function serializeDiagramExport(def: DiagramDefinitionV1, format: DiagramExportFormat) {
  if (format === "mermaid") return { body: renderDiagramMermaid(def), contentType: "text/plain; charset=utf-8", ext: "mmd" };
  if (format === "dot") return { body: renderDiagramDot(def), contentType: "text/vnd.graphviz; charset=utf-8", ext: "dot" };
  return { body: renderDiagramSvg(def), contentType: "image/svg+xml; charset=utf-8", ext: "svg" };
}

export async function GET(request: NextRequest, context: { readonly params: Promise<{ readonly id: string }> }) {
  const { id } = await context.params;
  const format = (request.nextUrl.searchParams.get("format") ?? "svg") as DiagramExportFormat;
  if (!FORMATS.has(format)) return NextResponse.json({ code: "INVALID_FORMAT", message: "Supported formats: svg, png, mermaid, dot." }, { status: 400 });

  if (isPublicDiagramId(id)) {
    const pubDiag = getPublicDiagram(id);
    if (!pubDiag) return NextResponse.json({ code: "NOT_FOUND", message: "Temporary public diagram expired." }, { status: 404 });
    if (pubDiag.definition.status !== "available") return NextResponse.json({ code: "DIAGRAM_UNAVAILABLE", message: "Unavailable diagrams cannot be exported." }, { status: 409 });
    const { body, contentType, ext } = serializeDiagramExport(pubDiag.definition, format);
    return new NextResponse(body, {
      status: 200,
      headers: { "Content-Type": contentType, "Content-Disposition": `attachment; filename="gituni-${pubDiag.diagramType}-${pubDiag.definition.metadata.commit_sha.slice(0, 7)}.${ext}"`, "Cache-Control": "no-store" },
    });
  }

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ code: "UNAUTHORIZED", message: "Sign in required." }, { status: 401 });

  const { data: row } = await supabase.from("diagram_definitions").select("id, diagram_type, status, definition").eq("id", id).maybeSingle();
  if (!row) return NextResponse.json({ code: "NOT_FOUND", message: "Diagram definition not found." }, { status: 404 });
  if (row.status !== "available") return NextResponse.json({ code: "DIAGRAM_UNAVAILABLE", message: "Unavailable diagrams cannot be exported." }, { status: 409 });

  const def = row.definition as DiagramDefinitionV1;
  try {
    const { body, contentType, ext } = serializeDiagramExport(def, format);
    const admin = createServiceSupabaseClient();
    await admin.from("diagram_exports").insert({ diagram_id: row.id, format, created_by: user.id, byte_size: Buffer.byteLength(body, "utf8") });
    return new NextResponse(body, {
      status: 200,
      headers: { "Content-Type": contentType, "Content-Disposition": `attachment; filename="gituni-${row.diagram_type}-${def.metadata.commit_sha.slice(0, 7)}.${ext}"`, "Cache-Control": "no-store, private" },
    });
  } catch (err) {
    if (err instanceof ExportSecurityError) return NextResponse.json({ code: err.code, message: err.message }, { status: 500 });
    return NextResponse.json({ code: "EXPORT_FAILED", message: err instanceof Error ? err.message : "Export failed." }, { status: 422 });
  }
}
