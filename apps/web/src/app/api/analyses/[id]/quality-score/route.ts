import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getOrCreateQualityScoreDetail } from "@/features/quality/service";

export async function GET(
  _request: Request,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Sign in required." }, { status: 401 });
  }

  const { id } = await context.params;
  try {
    const detail = await getOrCreateQualityScoreDetail(id);
    if (!detail) {
      return NextResponse.json({ code: "NOT_FOUND", message: "Quality scorecard not found for this snapshot." }, { status: 404 });
    }
    return NextResponse.json(detail);
  } catch {
    return NextResponse.json({ code: "QUALITY_ERROR", message: "Could not load repository quality scorecard." }, { status: 500 });
  }
}
