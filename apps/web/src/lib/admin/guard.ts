import "server-only";
import crypto from "node:crypto";
import { notFound } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { getVerifiedUser } from "@/lib/supabase/server";
import { getRequestClientContext, recordAuthEvent } from "@/lib/security/rate-limit";
import { checkAdminRateLimit, type AdminRateBucket } from "./rate-limit";

export interface AdminRequestContext {
  readonly request_id: string;
  readonly ip_hash: string;
  readonly ua_family: string;
}

export interface VerifiedAdminSession {
  readonly supabase: Awaited<ReturnType<typeof getVerifiedUser>>["supabase"];
  readonly userId: string;
  readonly requestId: string;
  readonly ctx: AdminRequestContext;
}

export const ADMIN_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  Vary: "Cookie",
  "X-Robots-Tag": "noindex, nofollow",
} as const;

export function adminJsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { ...ADMIN_NO_STORE_HEADERS, ...(extraHeaders ?? {}) },
  });
}

export async function checkIsAdmin(): Promise<{
  readonly isAdmin: boolean;
  readonly userId: string | null;
  readonly supabase: Awaited<ReturnType<typeof getVerifiedUser>>["supabase"];
}> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return { isAdmin: false, userId: null, supabase };
  const { data, error } = await supabase.rpc("is_admin");
  return { isAdmin: !error && data === true, userId: user.id, supabase };
}

export async function requireAdminPage(): Promise<VerifiedAdminSession> {
  const check = await checkIsAdmin();
  if (!check.isAdmin || !check.userId) {
    notFound();
  }
  const reqCtx = await getRequestClientContext();
  const requestId = crypto.randomUUID();
  return {
    supabase: check.supabase,
    userId: check.userId,
    requestId,
    ctx: { request_id: requestId, ip_hash: reqCtx.ipHash, ua_family: reqCtx.userAgentFamily },
  };
}

function isSameOriginPost(request: NextRequest): boolean {
  if (request.method === "GET" || request.method === "HEAD") return true;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).origin === request.nextUrl.origin;
  } catch {
    return false;
  }
}

export async function requireAdminApi(
  request: NextRequest,
  bucket: AdminRateBucket = "api",
): Promise<{ readonly ok: true; readonly session: VerifiedAdminSession } | { readonly ok: false; readonly response: NextResponse }> {
  const requestId = crypto.randomUUID();
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return {
      ok: false,
      response: adminJsonResponse({ code: "UNAUTHORIZED", message: "Authentication required.", requestId }, 401),
    };
  }

  const { data: isAdmin, error } = await supabase.rpc("is_admin");
  if (error || isAdmin !== true) {
    void recordAuthEvent({ event: "admin_access_denied", userId: user.id, meta: { path: request.nextUrl.pathname } });
    return {
      ok: false,
      response: adminJsonResponse({ code: "ADMIN_FORBIDDEN", message: "Administrator access required.", requestId }, 403),
    };
  }

  if (!isSameOriginPost(request)) {
    return {
      ok: false,
      response: adminJsonResponse({ code: "CSRF_ORIGIN_MISMATCH", message: "Cross-origin request rejected.", requestId }, 403),
    };
  }

  if (!checkAdminRateLimit(user.id, "api") || (bucket !== "api" && !checkAdminRateLimit(user.id, bucket))) {
    return {
      ok: false,
      response: adminJsonResponse({ code: "RATE_LIMITED", message: "Too many administrative requests. Slow down and retry.", requestId }, 429),
    };
  }

  const reqCtx = await getRequestClientContext();
  return {
    ok: true,
    session: {
      supabase,
      userId: user.id,
      requestId,
      ctx: { request_id: requestId, ip_hash: reqCtx.ipHash, ua_family: reqCtx.userAgentFamily },
    },
  };
}
