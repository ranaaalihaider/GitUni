import { NextResponse } from "next/server";
import { getPublicAnalysis, isPublicSnapshotId, toClientPublicAnalysisPayload } from "@/lib/public-analysis/store";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  if (!isPublicSnapshotId(id)) {
    return NextResponse.json({ code: "NOT_FOUND", message: "Public analysis session not found." }, { status: 404 });
  }
  const entry = getPublicAnalysis(id);
  if (!entry) {
    return NextResponse.json({ code: "EXPIRED", message: "This temporary public analysis has expired. Re-enter the repository URL to analyze again." }, { status: 404 });
  }
  return NextResponse.json(toClientPublicAnalysisPayload(entry), { headers: { "Cache-Control": "no-store" } });
}
