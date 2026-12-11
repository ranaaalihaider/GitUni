const CODE_LINE_PATTERNS: readonly RegExp[] = [
  /^\s*import\s+[\s\S]*\s+from\s+["'`]/,
  /^\s*export\s+(?:default\s+|async\s+)?(?:function|const|let|class|interface|type)\b/,
  /^\s*(?:const|let|var|function|class|interface|type)\s+[A-Za-z_$]/,
  /=>\s*\{?/,
  /<\/[A-Za-z][A-Za-z0-9._-]*>/,
  /[{};]\s*$/,
];

const CODE_TOKEN_RX = /(?:=>|===|!==|\bconst\b|\blet\b|\bfunction\b|\bimport\b|\bexport\b|\breturn\b|\bawait\b|[{}();])/g;

function looksLikeCodeLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 4) return false;
  return CODE_LINE_PATTERNS.some((rx) => rx.test(trimmed));
}

export function containsSourceLikeBlock(input: string): boolean {
  if (!input) return false;
  const lines = input.split(/\r?\n/);
  let consecutive = 0;

  for (const line of lines) {
    if (line.length > 200) {
      const tokens = line.match(CODE_TOKEN_RX);
      if (tokens && tokens.length >= 5) return true;
    }
    if (looksLikeCodeLine(line)) {
      consecutive += 1;
      if (consecutive >= 3) return true;
    } else if (line.trim().length > 0) {
      consecutive = 0;
    }
  }
  return false;
}
