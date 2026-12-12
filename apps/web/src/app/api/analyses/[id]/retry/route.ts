import { NextResponse, type NextRequest } from "next/server";
import { retryAnalysisJob } from "@/lib/analysis/job-route-service";

export async function POST(
  _request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> }
) {
  const { id } = await context.params;
  const result = await retryAnalysisJob(id);
  if (!result.ok) return NextResponse.json(result.body, { status: result.status });
  return NextResponse.json(result.body, { status: 201 });
}
