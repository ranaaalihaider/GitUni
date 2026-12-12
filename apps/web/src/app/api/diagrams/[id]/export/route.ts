import { NextRequest, NextResponse } from "next/server";
import type { DiagramExportFormat } from "@gituni/contracts";
import { exportStoredDiagram, serializeDiagramExport } from "@/lib/diagrams/export-service";
import { getPublicDiagram, isPublicDiagramId } from "@/lib/public-analysis/store";

const FORMATS = new Set<DiagramExportFormat>(["svg", "mermaid", "dot", "png"]);

export async function GET(request: NextRequest, context: { readonly params: Promise<{ readonly id: string }> }) {
  const { id } = await context.params;
  const format = (request.nextUrl.searchParams.get("format") ?? "svg") as DiagramExportFormat;
  if (!FORMATS.has(format)) {
    return NextResponse.json({ code: "INVALID_FORMAT", message: "Supported formats: svg, png, mermaid, dot." }, { status: 400 });
  }

  if (isPublicDiagramId(id)) {
    const pubDiag = getPublicDiagram(id);
    if (!pubDiag) return NextResponse.json({ code: "NOT_FOUND", message: "Temporary public diagram expired." }, { status: 404 });
    if (pubDiag.definition.status !== "available") {
      return NextResponse.json({ code: "DIAGRAM_UNAVAILABLE", message: "Unavailable diagrams cannot be exported." }, { status: 409 });
    }
    const { body, contentType, ext } = serializeDiagramExport(pubDiag.definition, format);
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="gituni-${pubDiag.diagramType}-${pubDiag.definition.metadata.commit_sha.slice(0, 7)}.${ext}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const result = await exportStoredDiagram(id, format);
  if (!result.ok) {
    return NextResponse.json({ code: result.code, message: result.message }, { status: result.status });
  }
  return new NextResponse(result.file.body, {
    status: 200,
    headers: {
      "Content-Type": result.file.contentType,
      "Content-Disposition": `attachment; filename="gituni-${result.diagramType}-${result.commitSha.slice(0, 7)}.${result.file.ext}"`,
      "Cache-Control": "no-store, private",
    },
  });
}
