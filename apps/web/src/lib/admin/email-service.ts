import "server-only";
import type { AdminEmailSettingsPublic } from "@gituni/contracts";
import type { VerifiedAdminSession } from "./guard";
import { callAdminRpc } from "./rpc";
import { savePlatformEmailSettings } from "@/lib/notifications/smtp-store";

type EmailSettingsInput = Parameters<typeof savePlatformEmailSettings>[1];

export function fetchAdminEmailSettings(session: VerifiedAdminSession) {
  return callAdminRpc<AdminEmailSettingsPublic>(session, "admin_get_email_settings");
}

export async function recordEmailAudit(
  session: VerifiedAdminSession,
  action: string,
  meta: Record<string, unknown>,
): Promise<void> {
  await session.supabase.rpc("admin_record_email_audit", {
    p_action: action,
    p_meta: meta,
    p_ctx: session.ctx,
  });
}

export type SaveEmailSettingsResult = { ok: true } | { ok: false; message: string };

export async function saveAdminEmailSettings(
  session: VerifiedAdminSession,
  input: EmailSettingsInput,
): Promise<SaveEmailSettingsResult> {
  const saved = await savePlatformEmailSettings(session.userId, input);
  if (!saved.ok) return { ok: false, message: saved.message };

  await recordEmailAudit(session, "email_settings_updated", {
    provider: input.provider,
    enabled: input.enabled,
    smtp_host: input.provider === "gmail" ? "smtp.gmail.com" : input.smtp_host,
    password_updated: saved.passwordUpdated,
  });
  return { ok: true };
}
