import { NextResponse, type NextRequest } from "next/server";
import { getVerifiedUser } from "@/lib/supabase/server";
import { verifySignedOAuthState } from "@/lib/crypto/token-crypto";
import { saveGitHubConnection } from "@/lib/github/connection-store";
import { recordAuthEvent } from "@/lib/security/rate-limit";
import { OAUTH_STATE_COOKIE } from "../connect/start/route";

function redirectWithStatus(origin: string, nextPath: string, key: string, value: string) {
  const dest = new URL(nextPath, origin);
  dest.searchParams.set(key, value);
  const res = NextResponse.redirect(dest);
  res.cookies.delete(OAUTH_STATE_COOKIE);
  return res;
}

async function exchangeOAuthCode(code: string, redirectUri: string): Promise<string | null> {
  const clientId = process.env.GITHUB_OAUTH_CLIENT_ID;
  const clientSecret = process.env.GITHUB_OAUTH_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;

  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { access_token?: string };
  return data.access_token ?? null;
}

async function fetchGitHubIdentity(token: string) {
  const res = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) return null;
  const scopesHeader = res.headers.get("x-oauth-scopes") ?? "";
  const scopes = scopesHeader
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const body = (await res.json()) as { id: number; login: string; avatar_url?: string };
  return { id: body.id, login: body.login, avatarUrl: body.avatar_url ?? null, scopes };
}

export async function GET(request: NextRequest) {
  const { user } = await getVerifiedUser();
  const origin = request.nextUrl.origin;
  if (!user) {
    return redirectWithStatus(origin, "/login", "error", "Sign in before connecting GitHub.");
  }

  const oauthError = request.nextUrl.searchParams.get("error");
  if (oauthError) {
    await recordAuthEvent({ event: "oauth_denied", userId: user.id, meta: { flow: "connect" } });
    return redirectWithStatus(origin, "/settings/profile", "gh_error", "GitHub authorization was cancelled or denied.");
  }

  const stateParam = request.nextUrl.searchParams.get("state");
  const code = request.nextUrl.searchParams.get("code");
  const stateCookie = request.cookies.get(OAUTH_STATE_COOKIE)?.value;
  const verified = verifySignedOAuthState(stateCookie, stateParam, user.id);

  if (!verified || !code) {
    return redirectWithStatus(origin, "/settings/profile", "gh_error", "Invalid or expired GitHub authorization state. Please try again.");
  }

  const token = await exchangeOAuthCode(code, `${origin}/api/github/callback`);
  if (!token) {
    return redirectWithStatus(origin, verified.nextPath, "gh_error", "Could not complete GitHub token exchange.");
  }

  const identity = await fetchGitHubIdentity(token);
  if (!identity) {
    return redirectWithStatus(origin, verified.nextPath, "gh_error", "Could not read GitHub account identity.");
  }

  const saved = await saveGitHubConnection({
    userId: user.id,
    githubUserId: identity.id,
    githubLogin: identity.login,
    githubAvatarUrl: identity.avatarUrl,
    accessToken: token,
    scopes: identity.scopes,
  });

  if (!saved.ok) {
    return redirectWithStatus(origin, verified.nextPath, "gh_error", saved.message);
  }
  return redirectWithStatus(origin, verified.nextPath, "gh_connected", "1");
}
