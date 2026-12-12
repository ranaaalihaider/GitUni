import { NextRequest, NextResponse } from "next/server";
import { getComparisonDiff } from "@/lib/comparisons/service";

export async function GET(
  _request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  const result = await getComparisonDiff(id);
  if (!result.ok) {
    return NextResponse.json({ code: result.code, message: result.message }, { status: result.status });
  }
  if (result.waiting) {
    return NextResponse.json({ status: "waiting_for_analysis", message: result.message }, { status: 202 });
  }
  return NextResponse.json({ diff: result.diff });
}
