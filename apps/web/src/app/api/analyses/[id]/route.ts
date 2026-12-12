import { NextResponse, type NextRequest } from "next/server";
import { deleteAnalysis, getAnalysisJobStatus } from "@/lib/analysis/job-route-service";

export async function GET(
  _request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  const result = await getAnalysisJobStatus(id);
  if (!result.ok) return NextResponse.json(result.body, { status: result.status });
  return NextResponse.json(result.body, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(
  _request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  const result = await deleteAnalysis(id);
  if (!result.ok) return NextResponse.json(result.body, { status: result.status });
  return NextResponse.json({ ok: true, repositoryId: result.repositoryId });
}
