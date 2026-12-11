import type { NextRequest } from "next/server";
import type { AdminEmailSettingsPublic } from "@gituni/contracts";
import { adminJsonResponse, requireAdminApi } from "@/lib/admin/guard";
import { callAdminRpc } from "@/lib/admin/rpc";
import { adminEmailSettingsSchema } from "@/lib/notifications/validation";
import { savePlatformEmailSettings } from "@/lib/notifications/smtp-store";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi(request, "api");
  if (!auth.ok) return auth.response;

  const res = await callAdminRpc<AdminEmailSettingsPublic>(auth.session, "admin_get_email_settings");
  return res.ok ? adminJsonResponse(res.data) : res.response;
}

export async function PUT(request: NextRequest) {
  const auth = await requireAdminApi(request, "mutation");
  if (!auth.ok) return auth.response;

  const raw = await request.json().catch(() => null);
  const parsed = adminEmailSettingsSchema.safeParse(raw);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message ?? "Invalid email configuration.";
    return adminJsonResponse({ code: "VALIDATION_ERROR", message: firstMsg, requestId: auth.session.requestId }, 422);
  }

  const saved = await savePlatformEmailSettings(auth.session.userId, parsed.data);
  if (!saved.ok) {
    return adminJsonResponse({ code: "VALIDATION_ERROR", message: saved.message, requestId: auth.session.requestId }, 422);
  }

  await auth.session.supabase.rpc("admin_record_email_audit", {
    p_action: "email_settings_updated",
    p_meta: {
      provider: parsed.data.provider,
      enabled: parsed.data.enabled,
      smtp_host: parsed.data.provider === "gmail" ? "smtp.gmail.com" : parsed.data.smtp_host,
      password_updated: saved.passwordUpdated,
    },
    p_ctx: auth.session.ctx,
  });

  const refreshed = await callAdminRpc<AdminEmailSettingsPublic>(auth.session, "admin_get_email_settings");
  return refreshed.ok ? adminJsonResponse(refreshed.data) : refreshed.response;
}
