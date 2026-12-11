import "server-only";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";

export interface AccountDisableDetails {
  readonly reasonCode: string | null;
  readonly reasonLabel: string;
  readonly reasonText: string | null;
  readonly disabledAt: string | null;
}

const REASON_LABELS: Readonly<Record<string, string>> = {
  policy_violation: "Policy Violation",
  abuse_or_spam: "Abuse or Spam",
  security_concern: "Security Concern",
  user_request: "User Request",
  inactive_cleanup: "Inactive Account Cleanup",
  reinstated_after_review: "Reinstated After Review",
  error_correction: "Administrative Correction",
  other: "Administrative Action",
};

export function formatDisableReasonCode(code: string | null | undefined): string {
  if (!code) return "Administrative Action";
  return REASON_LABELS[code] ?? code.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export async function getDisableReasonByUserId(userId: string): Promise<AccountDisableDetails | null> {
  const svc = createServiceSupabaseClient();
  const { data: profile } = await svc
    .from("profiles")
    .select("account_status")
    .eq("id", userId)
    .maybeSingle();

  if (!profile || profile.account_status !== "disabled") return null;

  const { data: audit } = await svc
    .from("admin_audit_log")
    .select("reason_code, reason_text, created_at")
    .eq("target_user_id", userId)
    .eq("action", "user_disabled")
    .order("seq", { ascending: false })
    .limit(1)
    .maybeSingle();

  return {
    reasonCode: audit?.reason_code ? String(audit.reason_code) : null,
    reasonLabel: formatDisableReasonCode(audit?.reason_code ? String(audit.reason_code) : null),
    reasonText: audit?.reason_text ? String(audit.reason_text) : null,
    disabledAt: audit?.created_at ? String(audit.created_at) : null,
  };
}

export async function getDisableReasonByEmail(email: string): Promise<AccountDisableDetails | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;

  const svc = createServiceSupabaseClient();
  const { data: usersPage } = await svc.auth.admin.listUsers({ page: 1, perPage: 200 });
  const matched = (usersPage?.users ?? []).find((u) => (u.email ?? "").toLowerCase() === normalized);
  if (!matched) return null;

  return getDisableReasonByUserId(matched.id);
}
