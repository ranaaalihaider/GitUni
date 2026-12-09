import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getOrCreateQualityScoreDetail } from "@/features/quality/service";

async function handleQualityScore(id: string, forceRegenerate: boolean) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Sign in required." }, { status: 401 });
  }
  try {
    const detail = await getOrCreateQualityScoreDetail(id, { forceRegenerate });
    if (!detail) {
      return NextResponse.json({ code: "NOT_FOUND", message: "Quality scorecard not found for this snapshot." }, { status: 404 });
    }
    return NextResponse.json(detail);
  } catch {
    return NextResponse.json({ code: "QUALITY_ERROR", message: "Could not load repository quality scorecard." }, { status: 500 });
  }
}

export async function GET(
  _request: Request,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  return handleQualityScore(id, false);
}

export async function POST(
  _request: Request,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  return handleQualityScore(id, true);
}
