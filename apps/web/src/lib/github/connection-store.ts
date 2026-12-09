import "server-only";
import type { GitHubConnectionPublic } from "@gituni/contracts";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { decryptSecret, encryptSecret } from "@/lib/crypto/token-crypto";
import { recordAuthEvent } from "@/lib/security/rate-limit";
import { logSafeError } from "@/lib/errors/redaction";

export interface ActiveGitHubToken {
  readonly token: string;
  readonly githubLogin: string;
  readonly scopes: readonly string[];
  readonly privateAccessGranted: boolean;
}

export async function getPublicGitHubConnection(
  userId: string
): Promise<GitHubConnectionPublic | null> {
  const admin = createServiceSupabaseClient();
  const { data } = await admin
    .from("github_connections")
    .select(
      "id, user_id, github_user_id, github_login, github_avatar_url, scopes, private_access_granted, status, connected_at, last_validated_at, disconnected_at"
    )
    .eq("user_id", userId)
    .maybeSingle();

  return (data as GitHubConnectionPublic | null) ?? null;
}

export async function getDecryptedGitHubToken(
  userId: string
): Promise<ActiveGitHubToken | null> {
  const admin = createServiceSupabaseClient();
  const { data } = await admin
    .from("github_connections")
    .select(
      "status, github_login, scopes, private_access_granted, access_token_enc, token_iv, token_auth_tag, token_key_version"
    )
    .eq("user_id", userId)
    .maybeSingle();

  if (!data || data.status !== "active" || !data.access_token_enc || !data.token_iv || !data.token_auth_tag) {
    return null;
  }
  try {
    const token = decryptSecret({
      ciphertextHex: String(data.access_token_enc),
      ivHex: String(data.token_iv),
      authTagHex: String(data.token_auth_tag),
      keyVersion: Number(data.token_key_version),
    });
    return {
      token,
      githubLogin: String(data.github_login ?? ""),
      scopes: (data.scopes as string[]) ?? [],
      privateAccessGranted: Boolean(data.private_access_granted),
    };
  } catch (err) {
    logSafeError("getDecryptedGitHubToken", "DECRYPT_FAILED", String(err));
    return null;
  }
}

export async function saveGitHubConnection(params: {
  readonly userId: string;
  readonly githubUserId: number;
  readonly githubLogin: string;
  readonly githubAvatarUrl: string | null;
  readonly accessToken: string;
  readonly scopes: readonly string[];
}): Promise<{ readonly ok: true } | { readonly ok: false; readonly code: string; readonly message: string }> {
  const admin = createServiceSupabaseClient();
  const { data: existingOwner } = await admin
    .from("github_connections")
    .select("user_id")
    .eq("github_user_id", params.githubUserId)
    .maybeSingle();

  if (existingOwner && existingOwner.user_id !== params.userId) {
    return {
      ok: false,
      code: "GITHUB_ALREADY_LINKED",
      message: "This GitHub account is already connected to another GitUni account.",
    };
  }

  const row = buildConnectionRow(params);
  const { error } = await admin.from("github_connections").upsert(row, { onConflict: "user_id" });
  if (error) {
    logSafeError("saveGitHubConnection", error.code ?? "UPSERT_FAILED", error.message);
    return { ok: false, code: "CONNECTION_SAVE_FAILED", message: "Could not save GitHub connection." };
  }
  await admin.from("profiles").update({ github_login_cache: params.githubLogin }).eq("id", params.userId);
  await recordAuthEvent({ event: "github_connected", userId: params.userId, meta: { privateAccessGranted: row.private_access_granted } });
  return { ok: true };
}

function buildConnectionRow(params: {
  readonly userId: string;
  readonly githubUserId: number;
  readonly githubLogin: string;
  readonly githubAvatarUrl: string | null;
  readonly accessToken: string;
  readonly scopes: readonly string[];
}) {
  const enc = encryptSecret(params.accessToken);
  const now = new Date().toISOString();
  return {
    user_id: params.userId,
    github_user_id: params.githubUserId,
    github_login: params.githubLogin,
    github_avatar_url: params.githubAvatarUrl,
    scopes: [...params.scopes],
    private_access_granted: params.scopes.includes("repo"),
    access_token_enc: enc.ciphertextHex,
    token_iv: enc.ivHex,
    token_auth_tag: enc.authTagHex,
    token_key_version: enc.keyVersion,
    status: "active",
    connected_at: now,
    last_validated_at: now,
    disconnected_at: null,
    updated_at: now,
  };
}

export async function markGitHubConnectionRevoked(userId: string): Promise<void> {
  const admin = createServiceSupabaseClient();
  const now = new Date().toISOString();
  await admin
    .from("github_connections")
    .update({
      status: "revoked",
      access_token_enc: null,
      token_iv: null,
      token_auth_tag: null,
      private_access_granted: false,
      updated_at: now,
    })
    .eq("user_id", userId);

  await admin
    .from("analysis_jobs")
    .update({
      status: "failed",
      stage: "failed",
      failure_code: "GITHUB_AUTH_REVOKED",
      failure_message: "GitHub authorization was revoked. Reconnect GitHub and retry.",
      is_retriable: true,
      finished_at: now,
    })
    .eq("user_id", userId)
    .in("status", ["pending", "processing"]);

  await recordAuthEvent({ event: "github_revoked", userId });
}

export async function disconnectGitHubConnection(userId: string): Promise<void> {
  const active = await getDecryptedGitHubToken(userId);
  if (active?.token) {
    await revokeGitHubGrant(active.token);
  }
  const admin = createServiceSupabaseClient();
  const now = new Date().toISOString();
  await admin
    .from("github_connections")
    .update({
      status: "disconnected",
      access_token_enc: null,
      token_iv: null,
      token_auth_tag: null,
      scopes: [],
      private_access_granted: false,
      disconnected_at: now,
      updated_at: now,
    })
    .eq("user_id", userId);

  await admin.from("profiles").update({ github_login_cache: null }).eq("id", userId);
  await recordAuthEvent({ event: "github_disconnected", userId });
}

async function revokeGitHubGrant(accessToken: string): Promise<void> {
  const clientId = process.env.GITHUB_OAUTH_CLIENT_ID;
  const clientSecret = process.env.GITHUB_OAUTH_CLIENT_SECRET;
  if (!clientId || !clientSecret) return;
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  try {
    await fetch(`https://api.github.com/applications/${clientId}/grant`, {
      method: "DELETE",
      headers: {
        Authorization: `Basic ${basic}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: JSON.stringify({ access_token: accessToken }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    logSafeError("revokeGitHubGrant", "REVOKE_CALL_FAILED", String(err));
  }
}
