import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getSnapshotFindings, getSnapshotHeaderContext } from "@/features/analysis/queries";
import { loadDiagramSnapshotData } from "@/features/diagrams/queries";
import { ExportSecurityError } from "@/lib/diagrams/exporters";
import { synthesizeArchitectureWiki } from "@/lib/wiki/synthesize";
import { renderArchMapMarkdown } from "@/lib/wiki/markdown-export";

export async function GET(
  _request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> }
) {
  const { id } = await context.params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ code: "UNAUTHORIZED", message: "Sign in required." }, { status: 401 });

  const ctx = await getSnapshotHeaderContext(id);
  if (!ctx) return NextResponse.json({ code: "NOT_FOUND", message: "Snapshot not found." }, { status: 404 });

  const [data, findings] = await Promise.all([
    loadDiagramSnapshotData(ctx.snapshot.id),
    getSnapshotFindings(ctx.snapshot.id),
  ]);
  if (!data) return NextResponse.json({ code: "MISSING_GRAPH", message: "Graph snapshot unavailable." }, { status: 409 });

  try {
    const wiki = synthesizeArchitectureWiki({ data, metrics: ctx.snapshot.repo_metrics, findings });
    const md = renderArchMapMarkdown(wiki);
    const safeName = ctx.repository.full_name.replace(/[^a-zA-Z0-9._-]/g, "-");
    return new NextResponse(md, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="ARCHITECTURE-${safeName}-${ctx.snapshot.commit_sha.slice(0, 7)}.md"`,
        "Cache-Control": "no-store, private",
      },
    });
  } catch (err) {
    if (err instanceof ExportSecurityError) return NextResponse.json({ code: err.code, message: err.message }, { status: 500 });
    return NextResponse.json({ code: "EXPORT_FAILED", message: "Could not render ARCHITECTURE.md." }, { status: 500 });
  }
}
