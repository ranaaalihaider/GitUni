import type { AdminReasonCode } from "@gituni/contracts";

export const REASON_CODE_LABELS: Readonly<Record<AdminReasonCode, string>> = {
  policy_violation: "Policy violation",
  abuse_or_spam: "Abuse or spam",
  security_concern: "Security concern",
  user_request: "User request",
  inactive_cleanup: "Inactive cleanup",
  reinstated_after_review: "Reinstated after review",
  error_correction: "Error correction",
  other: "Other",
};

export function maskEmail(email: string | null | undefined): string {
  if (!email) return "***";
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf("@");
  if (atIdx <= 0) return "***";
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  const prefix = local.length <= 1 ? local : local.slice(0, 2);
  return `${prefix}***@${domain}`;
}

export function formatRepoLabel(repoId: string, fullName: string | null | undefined, isPrivate: boolean): string {
  const shortId = repoId.slice(0, 8);
  if (isPrivate) return `private · ${shortId}`;
  return fullName && fullName.trim().length > 0 ? fullName.trim() : shortId;
}

export function formatDurationMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || ms < 0) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const secs = ms / 1000;
  if (secs < 60) return `${secs.toFixed(1)} s`;
  const mins = Math.floor(secs / 60);
  const rem = Math.round(secs % 60);
  return `${mins}m ${rem}s`;
}

export function formatAgeSeconds(secs: number | null | undefined): string {
  if (secs === null || secs === undefined || secs < 0) return "—";
  if (secs < 60) return `${Math.round(secs)}s`;
  if (secs < 3600) return `${Math.floor(secs / 60)}m ${Math.round(secs % 60)}s`;
  const hrs = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  return `${hrs}h ${mins}m`;
}
