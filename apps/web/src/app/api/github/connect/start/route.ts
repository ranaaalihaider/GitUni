import { NextResponse, type NextRequest } from "next/server";
import { getVerifiedUser } from "@/lib/supabase/server";
import { createSignedOAuthState } from "@/lib/crypto/token-crypto";
import { sanitizeSafeRedirectPath } from "@/lib/validation/auth";

export const OAUTH_STATE_COOKIE = "gituni_gh_oauth_state";

function buildAuthorizeUrl(
  clientId: string,
  origin: string,
  state: string,
  mode: "public" | "private"
): string {
  const scope = mode === "private" ? "read:user repo" : "read:user";
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${origin}/api/github/callback`,
    scope,
    state,
    allow_signup: "false",
  });
  return `https://github.com/login/oauth/authorize?${params.toString()}`;
}

async function parseStartPayload(request: NextRequest) {
  const isJson = (request.headers.get("content-type") ?? "").includes("application/json");
  if (isJson) {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    return { isJson, rawMode: String(body.mode ?? "public"), rawConsent: String(body.consent ?? ""), rawNext: String(body.next ?? "/repositories") };
  }
  const form = await request.formData();
  return { isJson, rawMode: String(form.get("mode") ?? "public"), rawConsent: String(form.get("consent") ?? ""), rawNext: String(form.get("next") ?? "/repositories") };
}

export async function POST(request: NextRequest) {
  const { user } = await getVerifiedUser();
  if (!user) return NextResponse.json({ code: "UNAUTHORIZED", message: "Sign in before connecting GitHub." }, { status: 401 });
  const clientId = process.env.GITHUB_OAUTH_CLIENT_ID;
  if (!clientId) return NextResponse.json({ code: "CONFIG_ERROR", message: "GitHub OAuth is not configured on the server." }, { status: 500 });

  const { isJson, rawMode, rawConsent, rawNext } = await parseStartPayload(request);
  const mode = rawMode === "private" ? "private" : "public";
  if (mode === "private" && rawConsent !== "confirmed") {
    return NextResponse.json({ code: "CONSENT_REQUIRED", message: "Explicit consent is required for private repository access." }, { status: 400 });
  }
  const safeNext = sanitizeSafeRedirectPath(rawNext);
  const { state, cookieValue } = createSignedOAuthState(user.id, mode, safeNext);
  const authorizeUrl = buildAuthorizeUrl(clientId, request.nextUrl.origin, state, mode);

  const response = isJson ? NextResponse.json({ authorizeUrl }) : NextResponse.redirect(authorizeUrl, 303);
  response.cookies.set(OAUTH_STATE_COOKIE, cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return response;
}
