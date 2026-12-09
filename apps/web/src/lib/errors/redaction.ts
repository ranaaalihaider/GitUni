const SECRET_PATTERNS: readonly RegExp[] = [
  /gh[pousr]_[A-Za-z0-9_]{10,}/g,
  /github_pat_[A-Za-z0-9_]{10,}/g,
  /sb_(?:secret|publishable)_[A-Za-z0-9_-]{8,}/g,
  /gsk_[A-Za-z0-9_-]{15,}/g,
  /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
  /(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  /postgresql:\/\/[^\s'"]+/gi,
];

export function redactSensitiveText(input: string): string {
  let output = input;
  for (const pattern of SECRET_PATTERNS) {
    output = output.replace(pattern, "[REDACTED]");
  }
  return output;
}

export function logSafeError(
  context: string,
  code: string,
  detail?: string
): void {
  const safeDetail = detail ? redactSensitiveText(detail).slice(0, 240) : "";
  console.error(
    JSON.stringify({
      ts: new Date().toISOString(),
      level: "error",
      context,
      code,
      detail: safeDetail,
    })
  );
}
