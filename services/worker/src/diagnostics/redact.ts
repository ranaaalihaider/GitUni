import {
  SECRET_PATTERN_RULES,
  computeShannonEntropy,
  isSafeNonSecretValue,
} from "../security/secret-patterns.ts";
import { containsSourceLikeBlock } from "./source-like.ts";

const EXTRA_SECRET_PATTERNS: readonly RegExp[] = [
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{8,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{8,}\b/g,
  /\bsb_(?:secret|publishable)_[A-Za-z0-9_-]{8,}\b/g,
  /\bgsk_[A-Za-z0-9_-]{12,}\b/g,
  /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
  /\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  /\b(?:postgres(?:ql)?|mongodb(?:\+srv)?|redis|rediss|mysql|mariadb):\/\/[^\s"'`]+/gi,
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g,
];

const EMAIL_RX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const IPV4_RX = /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g;
const IPV6_RX = /\b(?:[0-9a-fA-F]{1,4}:){3,7}[0-9a-fA-F]{1,4}\b/g;
const ENTROPY_TOKEN_RX = /\b[A-Za-z0-9_\-+/=]{20,220}\b/g;

function stripControlChars(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    const keep = c === 9 || c === 10 || c === 13 || (c >= 32 && c !== 127);
    out += keep ? input[i] : " ";
  }
  return out;
}

const SECRET_ENV_NAMES = [
  "SUPABASE_SECRET_KEY",
  "SUPABASE_DB_URL",
  "GITHUB_OAUTH_CLIENT_SECRET",
  "GITHUB_TOKEN_ENC_KEY",
  "GRAPH_SERVICE_SHARED_SECRET",
  "GROQ_API_KEY",
] as const;

export interface RedactionOutcome {
  readonly text: string;
  readonly rulesHit: number;
  readonly guardHit: boolean;
}

export function collectSecretEnvValues(): readonly string[] {
  const out: string[] = [];
  for (const name of SECRET_ENV_NAMES) {
    const val = process.env[name];
    if (val && val.trim().length >= 8) out.push(val.trim());
  }
  return out;
}

export function normalizeRelativePath(rawPath: string, workDir?: string): string {
  let s = rawPath.trim().replace(/^file:\/\//i, "").replace(/\\/g, "/");
  if (workDir) {
    const normWork = workDir.replace(/\\/g, "/").replace(/\/+$/, "");
    if (normWork && s.toLowerCase().startsWith(normWork.toLowerCase())) {
      s = s.slice(normWork.length);
    }
  }
  s = s
    .replace(/^[A-Za-z]:\/(?:Users|home)\/[^/]+\//i, "")
    .replace(/^\/(?:tmp|var\/tmp|home\/[^/]+|Users\/[^/]+)\//i, "")
    .replace(/^gituni\/[0-9a-f-]{8,}\//i, "")
    .replace(/^\/+/, "");

  const segments = s.split("/").filter((seg) => seg !== "" && seg !== "." && seg !== "..");
  const cleaned = segments.join("/").replace(/[^A-Za-z0-9._/@()[\]-]/g, "?");
  return cleaned.slice(0, 300);
}

function redactPatternHits(input: string, envSecrets: readonly string[]): { text: string; hits: number } {
  let text = stripControlChars(input);
  let hits = 0;

  for (const secret of envSecrets) {
    if (secret.length >= 8 && text.includes(secret)) {
      text = text.split(secret).join("[REDACTED]");
      hits += 1;
    }
  }
  for (const rule of SECRET_PATTERN_RULES) {
    const rx = new RegExp(rule.regex.source, rule.regex.flags);
    text = text.replace(rx, () => { hits += 1; return "[REDACTED]"; });
  }
  for (const pat of EXTRA_SECRET_PATTERNS) {
    const rx = new RegExp(pat.source, pat.flags);
    text = text.replace(rx, () => { hits += 1; return "[REDACTED]"; });
  }
  return { text, hits };
}

function redactEntropyAndPii(input: string): { text: string; hits: number } {
  let hits = 0;
  let text = input.replace(ENTROPY_TOKEN_RX, (tok) => {
    if (tok === "[REDACTED]" || isSafeNonSecretValue(tok)) return tok;
    if (tok.includes("/") && /^[A-Za-z0-9_./-]+$/.test(tok)) return tok;
    if (/^[A-Za-z]+$/.test(tok)) return tok;
    if (computeShannonEntropy(tok) >= 3.8) {
      hits += 1;
      return "[REDACTED]";
    }
    return tok;
  });
  text = text.replace(EMAIL_RX, () => { hits += 1; return "[email]"; });
  text = text.replace(IPV4_RX, () => { hits += 1; return "[ip]"; });
  text = text.replace(IPV6_RX, () => { hits += 1; return "[ip]"; });
  return { text, hits };
}

export function redactDiagnosticText(
  input: string,
  envSecrets: readonly string[] = collectSecretEnvValues(),
): RedactionOutcome {
  const step1 = redactPatternHits(input, envSecrets);
  const step2 = redactEntropyAndPii(step1.text);
  let text = step2.text;
  let rulesHit = step1.hits + step2.hits;
  let guardHit = false;

  if (containsSourceLikeBlock(text)) {
    text = "[REDACTED]";
    rulesHit += 1;
    guardHit = true;
  }
  return { text, rulesHit, guardHit };
}

export function sanitizeStackFrames(stack: string | undefined, workDir?: string): readonly string[] {
  if (!stack) return [];
  const frames: string[] = [];
  for (const rawLine of stack.split(/\r?\n/)) {
    if (frames.length >= 12) break;
    const match = /\(?((?:[A-Za-z]:)?[^():\s]+):(\d+)(?::\d+)?\)?/.exec(rawLine);
    if (!match) continue;
    const rawFile = match[1] ?? "";
    const lineNum = match[2] ?? "";
    if (rawFile.includes("node_modules")) continue;

    const normalized = rawFile.replace(/\\/g, "/");
    const ownedIdx = normalized.search(/(?:^|\/)(?:services|packages|apps)\//);
    if (ownedIdx < 0) continue;
    const relPath = normalizeRelativePath(normalized.slice(ownedIdx), workDir);
    if (!/^(?:services|packages|apps)\//.test(relPath)) continue;

    const fnMatch = /^\s*at\s+([A-Za-z0-9_.$<>]+)\s+\(/.exec(rawLine);
    const fnName = fnMatch?.[1] ? ` ${fnMatch[1].replace(/[^A-Za-z0-9_.$<>]/g, "")}` : "";
    frames.push(`${relPath}:${lineNum}${fnName}`.slice(0, 160));
  }
  return frames;
}
