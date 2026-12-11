import type { AdminJobDetail, AdminJobEventItem, JobDiagnosticV1 } from "@gituni/contracts";
import { redactSensitiveText } from "@/lib/errors/redaction";

const GUARD_REPLACEMENT = "[REDACTED_BY_ADMIN_GUARD]";

const EXTENDED_SECRET_PATTERNS: readonly RegExp[] = [
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9_]{16,}\b/g,
  /\bwhsec_[A-Za-z0-9_-]{14,}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  /\bxox[baprs]-[0-9]{10,}-[A-Za-z0-9-]{14,}\b/g,
  /\b(?:mongodb(?:\+srv)?|redis|rediss|mysql|mariadb|amqp|amqps):\/\/[^\s"'`]+/gi,
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g,
];

const CODE_LINE_RX: readonly RegExp[] = [
  /^\s*import\s+[\s\S]*\s+from\s+["'`]/,
  /^\s*export\s+(?:default\s+|async\s+)?(?:function|const|let|class|interface|type)\b/,
  /^\s*(?:const|let|var|function|class|interface|type)\s+[A-Za-z_$]/,
  /=>\s*\{?/,
  /<\/[A-Za-z][A-Za-z0-9._-]*>/,
  /[{};]\s*$/,
];

const CODE_TOKEN_RX = /(?:=>|===|!==|\bconst\b|\blet\b|\bfunction\b|\bimport\b|\bexport\b|\breturn\b|\bawait\b|[{}();])/g;

export function containsSourceLikeCode(input: string): boolean {
  if (!input) return false;
  const lines = input.split(/\r?\n/);
  let consecutive = 0;
  for (const line of lines) {
    if (line.length > 200) {
      const tokens = line.match(CODE_TOKEN_RX);
      if (tokens && tokens.length >= 5) return true;
    }
    const trimmed = line.trim();
    if (trimmed.length >= 4 && CODE_LINE_RX.some((rx) => rx.test(trimmed))) {
      consecutive += 1;
      if (consecutive >= 3) return true;
    } else if (trimmed.length > 0) {
      consecutive = 0;
    }
  }
  return false;
}

export function scanAdminString(raw: string): { readonly text: string; readonly hit: boolean } {
  if (!raw) return { text: raw, hit: false };
  const afterCore = redactSensitiveText(raw);
  let hit = afterCore !== raw;
  let current = hit ? afterCore.replace(/\[REDACTED\]/g, GUARD_REPLACEMENT) : raw;

  for (const rx of EXTENDED_SECRET_PATTERNS) {
    const fresh = new RegExp(rx.source, rx.flags);
    const next = current.replace(fresh, () => {
      hit = true;
      return GUARD_REPLACEMENT;
    });
    current = next;
  }
  if (containsSourceLikeCode(current)) {
    return { text: GUARD_REPLACEMENT, hit: true };
  }
  return { text: current, hit };
}

function scanEventData(data: Readonly<Record<string, unknown>>): { readonly data: Readonly<Record<string, unknown>>; readonly hits: number } {
  let hits = 0;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (typeof v === "string") {
      const r = scanAdminString(v);
      if (r.hit) hits += 1;
      out[k] = r.text;
    } else {
      out[k] = v;
    }
  }
  return { data: out, hits };
}

function scanDiagnostic(diag: JobDiagnosticV1): { readonly diagnostic: JobDiagnosticV1; readonly hits: number } {
  let hits = 0;
  const msgScan = diag.message ? scanAdminString(diag.message) : null;
  if (msgScan?.hit) hits += 1;

  const stackScan = diag.stack?.map((frame) => {
    const r = scanAdminString(frame);
    if (r.hit) hits += 1;
    return r.text;
  });

  const fileScan = diag.failing_file?.path ? scanAdminString(diag.failing_file.path) : null;
  if (fileScan?.hit) hits += 1;

  return {
    hits,
    diagnostic: {
      ...diag,
      ...(msgScan ? { message: msgScan.text } : {}),
      ...(stackScan ? { stack: stackScan } : {}),
      ...(diag.failing_file && fileScan
        ? { failing_file: { ...diag.failing_file, path: fileScan.text } }
        : {}),
    },
  };
}

export function applyAdminJobPayloadGuard(
  detail: AdminJobDetail,
  scanner: (s: string) => { readonly text: string; readonly hit: boolean } = scanAdminString,
): { readonly detail: AdminJobDetail; readonly guardTriggered: boolean; readonly rulesHit: number } {
  try {
    let rulesHit = 0;
    const failMsg = detail.failure_message ? scanner(detail.failure_message) : null;
    if (failMsg?.hit) rulesHit += 1;

    const events: AdminJobEventItem[] = detail.events.map((ev) => {
      const m = scanner(ev.message);
      if (m.hit) rulesHit += 1;
      const d = scanEventData(ev.data ?? {});
      rulesHit += d.hits;
      return { ...ev, message: m.text, data: d.data };
    });

    const diagResult = detail.diagnostic ? scanDiagnostic(detail.diagnostic) : null;
    if (diagResult) rulesHit += diagResult.hits;

    const guardTriggered = rulesHit > 0;
    return {
      guardTriggered,
      rulesHit,
      detail: {
        ...detail,
        failure_message: failMsg ? failMsg.text : detail.failure_message,
        events,
        diagnostic: diagResult ? diagResult.diagnostic : detail.diagnostic,
        diagnostic_status: guardTriggered ? "guard_filtered" : detail.diagnostic_status,
      },
    };
  } catch {
    // Fail closed: omit diagnostic completely on any guard error
    return {
      guardTriggered: true,
      rulesHit: 1,
      detail: {
        ...detail,
        diagnostic: null,
        diagnostic_status: "guard_filtered",
      },
    };
  }
}
