import "server-only";
import type { AdminEmailSettingsInput } from "@gituni/contracts";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { decryptSecret, encryptSecret } from "@/lib/crypto/token-crypto";

export interface DecryptedSmtpConfig {
  readonly enabled: boolean;
  readonly provider: "gmail" | "smtp";
  readonly senderName: string;
  readonly host: string;
  readonly port: number;
  readonly secure: boolean;
  readonly user: string;
  readonly password: string;
}

function maskPasswordHint(password: string): string {
  const compact = password.replace(/\s+/g, "");
  if (compact.length <= 4) return "••••";
  return `••••••••••••${compact.slice(-4)}`;
}

export async function getDecryptedSmtpConfig(): Promise<DecryptedSmtpConfig | null> {
  const svc = createServiceSupabaseClient();
  const { data } = await svc
    .from("platform_email_settings")
    .select("enabled, provider, sender_name, smtp_host, smtp_port, smtp_secure, smtp_user, smtp_pass_enc, smtp_pass_iv, smtp_pass_auth_tag, smtp_pass_key_version")
    .eq("id", 1)
    .maybeSingle();

  if (!data || !data.smtp_user || !data.smtp_pass_enc || !data.smtp_pass_iv || !data.smtp_pass_auth_tag) {
    return null;
  }

  const password = decryptSecret({
    ciphertextHex: String(data.smtp_pass_enc),
    ivHex: String(data.smtp_pass_iv),
    authTagHex: String(data.smtp_pass_auth_tag),
    keyVersion: Number(data.smtp_pass_key_version ?? 1),
  });

  return {
    enabled: Boolean(data.enabled),
    provider: data.provider === "smtp" ? "smtp" : "gmail",
    senderName: String(data.sender_name || "GitUni Alerts"),
    host: String(data.smtp_host || "smtp.gmail.com"),
    port: Number(data.smtp_port || 465),
    secure: Boolean(data.smtp_secure),
    user: String(data.smtp_user),
    password,
  };
}

function buildEncryptedPasswordFields(
  normalizedPass: string,
  existing: { smtp_pass_enc: unknown; smtp_pass_iv: unknown; smtp_pass_auth_tag: unknown; smtp_pass_key_version: unknown; smtp_pass_hint: unknown } | null,
) {
  if (!normalizedPass) {
    return {
      smtp_pass_enc: existing!.smtp_pass_enc,
      smtp_pass_iv: existing!.smtp_pass_iv,
      smtp_pass_auth_tag: existing!.smtp_pass_auth_tag,
      smtp_pass_key_version: existing!.smtp_pass_key_version,
      smtp_pass_hint: existing!.smtp_pass_hint,
    };
  }
  const enc = encryptSecret(normalizedPass);
  return {
    smtp_pass_enc: enc.ciphertextHex,
    smtp_pass_iv: enc.ivHex,
    smtp_pass_auth_tag: enc.authTagHex,
    smtp_pass_key_version: enc.keyVersion,
    smtp_pass_hint: maskPasswordHint(normalizedPass),
  };
}

export async function savePlatformEmailSettings(
  adminUserId: string,
  input: AdminEmailSettingsInput,
): Promise<{ readonly ok: true; readonly passwordUpdated: boolean } | { readonly ok: false; readonly message: string }> {
  const svc = createServiceSupabaseClient();
  const { data: existing } = await svc
    .from("platform_email_settings")
    .select("smtp_pass_enc, smtp_pass_iv, smtp_pass_auth_tag, smtp_pass_key_version, smtp_pass_hint")
    .eq("id", 1)
    .maybeSingle();

  const rawPass = (input.smtp_password ?? "").trim();
  const normalizedPass = input.provider === "gmail" ? rawPass.replace(/\s+/g, "") : rawPass;
  if (!normalizedPass && !existing?.smtp_pass_enc) {
    return { ok: false, message: "Enter your Gmail App Password (or SMTP password) to save settings." };
  }

  const encFields = buildEncryptedPasswordFields(normalizedPass, existing);
  const { error } = await svc.from("platform_email_settings").upsert(
    {
      id: 1,
      provider: input.provider,
      enabled: input.enabled,
      sender_name: input.sender_name,
      smtp_host: input.provider === "gmail" ? "smtp.gmail.com" : input.smtp_host,
      smtp_port: input.provider === "gmail" ? 465 : input.smtp_port,
      smtp_secure: input.provider === "gmail" ? true : input.smtp_secure,
      smtp_user: input.smtp_user,
      ...encFields,
      updated_by: adminUserId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  );

  if (error) return { ok: false, message: "Could not save email settings." };
  return { ok: true, passwordUpdated: Boolean(normalizedPass) };
}

export async function recordPlatformEmailTestOutcome(status: "ok" | "error", errorMessage: string | null): Promise<void> {
  const svc = createServiceSupabaseClient();
  await svc
    .from("platform_email_settings")
    .update({
      last_tested_at: new Date().toISOString(),
      last_test_status: status,
      last_test_error: errorMessage ? errorMessage.slice(0, 240) : null,
    })
    .eq("id", 1);
}
