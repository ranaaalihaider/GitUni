import "server-only";
import crypto from "node:crypto";
import type { AuthEventType } from "@gituni/contracts";
import { headers } from "next/headers";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { logSafeError } from "@/lib/errors/redaction";

const SIGNIN_WINDOW_MS = 15 * 60 * 1000;
const SIGNIN_MAX_FAILURES = 5;
const HOURLY_WINDOW_MS = 60 * 60 * 1000;
const HOURLY_IP_MAX = 5;

export function hashIdentifier(value: string): string {
  const salt = process.env.GITHUB_TOKEN_ENC_KEY ?? "gituni-dev-salt";
  return crypto
    .createHmac("sha256", salt)
    .update(value.trim().toLowerCase())
    .digest("hex");
}

function classifyUserAgent(ua: string | null): string {
  if (!ua) return "unknown";
  if (/edg\//i.test(ua)) return "Edge";
  if (/chrome\//i.test(ua)) return "Chrome";
  if (/firefox\//i.test(ua)) return "Firefox";
  if (/safari\//i.test(ua)) return "Safari";
  return "other";
}

export async function getRequestClientContext(): Promise<{
  readonly ipHash: string;
  readonly userAgentFamily: string;
}> {
  const hdrs = await headers();
  const forwarded = hdrs.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || hdrs.get("x-real-ip") || "127.0.0.1";
  return {
    ipHash: hashIdentifier(ip),
    userAgentFamily: classifyUserAgent(hdrs.get("user-agent")),
  };
}

export async function recordAuthEvent(params: {
  readonly event: AuthEventType;
  readonly userId?: string | null;
  readonly email?: string | null;
  readonly meta?: Record<string, string | boolean | number>;
}): Promise<void> {
  try {
    const ctx = await getRequestClientContext();
    const admin = createServiceSupabaseClient();
    await admin.from("auth_events").insert({
      user_id: params.userId ?? null,
      event: params.event,
      ip_hash: ctx.ipHash,
      email_hash: params.email ? hashIdentifier(params.email) : null,
      user_agent_family: ctx.userAgentFamily,
      meta: params.meta ?? {},
    });
  } catch (err) {
    logSafeError("recordAuthEvent", "AUTH_EVENT_INSERT_FAILED", String(err));
  }
}

export async function isSignInRateLimited(email: string): Promise<boolean> {
  try {
    const ctx = await getRequestClientContext();
    const admin = createServiceSupabaseClient();
    const since = new Date(Date.now() - SIGNIN_WINDOW_MS).toISOString();
    const { count } = await admin
      .from("auth_events")
      .select("id", { count: "exact", head: true })
      .eq("event", "signin_fail")
      .eq("email_hash", hashIdentifier(email))
      .eq("ip_hash", ctx.ipHash)
      .gte("created_at", since);
    return (count ?? 0) >= SIGNIN_MAX_FAILURES;
  } catch {
    return false;
  }
}

export async function isHourlyIpRateLimited(
  event: "signup" | "reset_requested"
): Promise<boolean> {
  try {
    const ctx = await getRequestClientContext();
    const admin = createServiceSupabaseClient();
    const since = new Date(Date.now() - HOURLY_WINDOW_MS).toISOString();
    const { count } = await admin
      .from("auth_events")
      .select("id", { count: "exact", head: true })
      .eq("event", event)
      .eq("ip_hash", ctx.ipHash)
      .gte("created_at", since);
    return (count ?? 0) >= HOURLY_IP_MAX;
  } catch {
    return false;
  }
}
