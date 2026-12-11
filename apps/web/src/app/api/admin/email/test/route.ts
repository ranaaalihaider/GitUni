import type { NextRequest } from "next/server";
import { adminJsonResponse, requireAdminApi } from "@/lib/admin/guard";
import { adminEmailTestSchema } from "@/lib/notifications/validation";
import { getDecryptedSmtpConfig, recordPlatformEmailTestOutcome } from "@/lib/notifications/smtp-store";
import { sendAdminSmtpTestEmail } from "@/lib/notifications/email-renderer";

export const dynamic = "force-dynamic";

function sanitizeSmtpError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/Invalid login|Username and Password not accepted|535/i.test(raw)) {
    return "Gmail rejected the login. Make sure 2-Step Verification is enabled and you entered a 16-character Google App Password (not your regular Gmail password).";
  }
  if (/ECONNREFUSED|ETIMEDOUT|ENOTFOUND/i.test(raw)) {
    return "Could not reach the SMTP server. Check host, port, and outbound network access.";
  }
  return raw.replace(/pass[^\s]*/gi, "[REDACTED]").slice(0, 220);
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminApi(request, "mutation");
  if (!auth.ok) return auth.response;

  const raw = await request.json().catch(() => ({}));
  const parsed = adminEmailTestSchema.safeParse(raw);
  if (!parsed.success) {
    return adminJsonResponse({ code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message ?? "Invalid test email.", requestId: auth.session.requestId }, 422);
  }

  const cfg = await getDecryptedSmtpConfig();
  if (!cfg) {
    return adminJsonResponse({ code: "SMTP_NOT_CONFIGURED", message: "Save your Gmail address and App Password before testing.", requestId: auth.session.requestId }, 400);
  }

  const targetEmail = parsed.data.to_email ?? cfg.user;
  try {
    await sendAdminSmtpTestEmail(cfg, targetEmail);
    await recordPlatformEmailTestOutcome("ok", null);
    await auth.session.supabase.rpc("admin_record_email_audit", {
      p_action: "email_test_sent",
      p_meta: { status: "ok", provider: cfg.provider },
      p_ctx: auth.session.ctx,
    });
    return adminJsonResponse({ ok: true, message: `Verified! A test email was sent to ${targetEmail}.` });
  } catch (err) {
    const safeMsg = sanitizeSmtpError(err);
    await recordPlatformEmailTestOutcome("error", safeMsg);
    await auth.session.supabase.rpc("admin_record_email_audit", {
      p_action: "email_test_sent",
      p_meta: { status: "error", provider: cfg.provider },
      p_ctx: auth.session.ctx,
    });
    return adminJsonResponse({ code: "SMTP_TEST_FAILED", message: safeMsg, requestId: auth.session.requestId }, 400);
  }
}
