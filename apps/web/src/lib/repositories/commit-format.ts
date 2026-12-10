/**
 * Pure client-safe helpers for formatting commit messages alongside short SHAs.
 */

export function normalizeCommitSubject(message: string | null | undefined): string | null {
  if (!message) return null;
  const firstLine = message.split(/\r?\n/)[0]?.replace(/\s+/g, " ").trim() ?? "";
  return firstLine.length > 0 ? firstLine : null;
}

export function truncateCommitMessage(message: string | null | undefined, maxLen = 52): string | null {
  const subject = normalizeCommitSubject(message);
  if (!subject) return null;
  if (subject.length <= maxLen) return subject;
  return `${subject.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

export interface CommitOptionFormatInput {
  readonly branch: string;
  readonly sha: string;
  readonly message?: string | null;
  readonly dateIso?: string;
  readonly maxLen?: number;
}

export function formatCommitOptionLabel({
  branch,
  sha,
  message,
  dateIso,
  maxLen = 42,
}: CommitOptionFormatInput): string {
  const shortSha = sha.slice(0, 7);
  const clipped = truncateCommitMessage(message, maxLen);
  if (clipped) {
    return `${branch} @ ${shortSha} — ${clipped}`;
  }
  const datePart = dateIso ? ` (${dateIso.slice(0, 10)})` : "";
  return `${branch} @ ${shortSha}${datePart}`;
}
