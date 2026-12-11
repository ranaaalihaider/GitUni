import type { AdminAuditItem } from "@gituni/contracts";

const FORMULA_PREFIX_RX = /^[=+\-@\t\r]/;

export function escapeCsvCell(raw: unknown): string {
  const str = raw === null || raw === undefined ? "" : String(raw);
  const safe = FORMULA_PREFIX_RX.test(str) ? `'${str}` : str;
  const escaped = safe.replace(/"/g, '""');
  return /[",\r\n]/.test(escaped) ? `"${escaped}"` : escaped;
}

const AUDIT_CSV_HEADERS = [
  "seq",
  "created_at",
  "source",
  "actor_label",
  "action",
  "target_type",
  "target_label",
  "reason_code",
  "reason_text",
  "before_state",
  "after_state",
  "meta",
] as const;

export function serializeAuditCsv(rows: readonly AdminAuditItem[]): string {
  const lines: string[] = [AUDIT_CSV_HEADERS.join(",")];
  for (const row of rows) {
    const cells = [
      row.seq,
      row.created_at,
      row.source,
      row.actor_label,
      row.action,
      row.target_type,
      row.target_label ?? "",
      row.reason_code ?? "",
      row.reason_text ?? "",
      JSON.stringify(row.before_state ?? {}),
      JSON.stringify(row.after_state ?? {}),
      JSON.stringify(row.meta ?? {}),
    ];
    lines.push(cells.map(escapeCsvCell).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}
