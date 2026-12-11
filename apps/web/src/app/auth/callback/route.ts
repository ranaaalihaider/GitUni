import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sanitizeSafeRedirectPath } from "@/lib/validation/auth";
import { recordAuthEvent } from "@/lib/security/rate-limit";

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const oauthError = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const nextPath = sanitizeSafeRedirectPath(url.searchParams.get("next"));

  if (oauthError) {
    await recordAuthEvent({
      event: "oauth_denied",
      meta: { reason: oauthError.slice(0, 64) },
    });
    const dest = new URL("/login", url.origin);
    dest.searchParams.set("error", "GitHub authorization was cancelled or denied.");
    return NextResponse.redirect(dest);
  }

  if (!code) {
    const dest = new URL("/login", url.origin);
    dest.searchParams.set("error", "Authentication callback was missing an authorization code.");
    return NextResponse.redirect(dest);
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    await recordAuthEvent({ event: "signin_fail", meta: { via: "callback" } });
    const dest = new URL("/login", url.origin);
    dest.searchParams.set("error", "Authentication could not be completed. Please try again.");
    return NextResponse.redirect(dest);
  }

  await recordAuthEvent({
    event: "signin_ok",
    userId: data.user.id,
    meta: { via: "callback" },
  });

  if (nextPath === "/reset-password") {
    return NextResponse.redirect(new URL("/reset-password", url.origin));
  }

  const { data: isAdminFlag } = await supabase.rpc("is_admin");
  if (isAdminFlag === true) {
    const adminDest = nextPath.startsWith("/admin") || nextPath.startsWith("/settings") ? nextPath : "/admin";
    return NextResponse.redirect(new URL(adminDest, url.origin));
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarding_completed, username, category")
    .eq("id", data.user.id)
    .maybeSingle();

  if (!profile?.onboarding_completed) {
    return NextResponse.redirect(new URL("/onboarding/category", url.origin));
  }

  return NextResponse.redirect(new URL(nextPath, url.origin));
}
