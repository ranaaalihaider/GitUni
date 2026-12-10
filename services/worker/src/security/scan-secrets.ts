import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import type { FindingRecord, FindingSeverity } from "@gituni/contracts";
import type { ParsedFileBundle } from "../parse/extract-file.ts";
import {
  isHighEntropySecretCandidate,
  isSafeNonSecretValue,
  isStrictTemplatePlaceholder,
  isTemplateConnectionString,
  maskSecretValue,
  SECRET_PATTERN_RULES,
} from "./secret-patterns.ts";

const IGNORED_DIRS = new Set(["node_modules", ".git", ".next", "dist", "build", "coverage", ".turbo", ".vercel", "out", "__pycache__"]);
const IGNORED_FILES = new Set(["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lockb", "tsconfig.tsbuildinfo"]);
const SCANNABLE_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json", ".yml", ".yaml", ".toml", ".ini", ".cfg", ".conf", ".sh", ".bash", ".bat", ".ps1", ".properties", ".xml", ".env", ".local", ".production", ".development", ".staging"]);
const SENSITIVE_KEY_RX = /(?:pass(?:word|wd)?|secret|api[_-]?(?:key|token)|access[_-]?(?:key|token)|auth[_-]?token|private[_-]?key|client[_-]?secret|signing[_-]?key|bearer[_-]?token|credential|db[_-]?url|database[_-]?url|connection[_-]?string|service[_-]?role)/i;
const PUBLIC_ENV_PREFIX_RX = /^(?:NEXT_PUBLIC_|VITE_|PUBLIC_|EXPO_PUBLIC_|REACT_APP_PUBLIC_)/;
const SAFE_ENV_TEMPLATE_RX = /\.env\.(?:example|sample|template|dist|schema)$/i;
const REAL_ENV_FILE_RX = /(?:^|\/)\.env(?:\.[a-z0-9_-]+)?$/i;
const MAX_SCAN_FILE_BYTES = 512 * 1024;

interface SecretHit {
  readonly ruleId: string;
  readonly severity: FindingSeverity;
  readonly layer: string;
  readonly confidence: "high" | "medium";
  readonly title: string;
  readonly message: string;
  readonly file: string;
  readonly line: number;
  readonly redacted: string;
  readonly remediation: string;
  readonly entropy?: number;
}

const SEV_RANK: Record<FindingSeverity, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
const LAYER_RANK: Readonly<Record<string, number>> = {
  provider_signature: 0,
  connection_string: 1,
  committed_env_file: 2,
  ast_contextual: 3,
  shannon_entropy: 4,
};

function isScannableFile(relPath: string): boolean {
  const base = path.posix.basename(relPath);
  if (IGNORED_FILES.has(base) || base.endsWith(".min.js") || base.endsWith(".map") || base.endsWith(".d.ts")) return false;
  if (REAL_ENV_FILE_RX.test(relPath) || base.startsWith("Dockerfile") || base.startsWith("docker-compose")) return true;
  return SCANNABLE_EXTS.has(path.posix.extname(base).toLowerCase());
}

function collectScannableFiles(repoRoot: string): string[] {
  const results: string[] = [];
  const walk = (dir: string, relPrefix: string) => {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) walk(path.join(dir, entry.name), relPrefix ? `${relPrefix}/${entry.name}` : entry.name);
        continue;
      }
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (!isScannableFile(rel)) continue;
      const full = path.join(dir, entry.name);
      try { if (fs.statSync(full).size <= MAX_SCAN_FILE_BYTES) results.push(rel); } catch { /* ignore */ }
    }
  };
  walk(repoRoot, "");
  return results.sort();
}

function scanPatternsOnLine(file: string, lineNum: number, lineText: string, out: SecretHit[]): void {
  for (const rule of SECRET_PATTERN_RULES) {
    rule.regex.lastIndex = 0;
    const m = rule.regex.exec(lineText);
    if (!m?.[0]) continue;
    const raw = m[0];
    if (rule.ruleId === "SEC-CONN-STRING" && isTemplateConnectionString(raw)) continue;
    const redacted = maskSecretValue(raw);
    out.push({
      ruleId: rule.ruleId, severity: rule.severity, layer: rule.layer, confidence: "high",
      title: `Exposed ${rule.provider}`,
      message: `Detected ${rule.provider} (${redacted}) in ${file}:${lineNum}. ${rule.remediation}`,
      file, line: lineNum, redacted, remediation: rule.remediation,
    });
  }
}

function scanTrackedEnvFile(file: string, lines: readonly string[], out: SecretHit[]): void {
  if (!REAL_ENV_FILE_RX.test(file) || SAFE_ENV_TEMPLATE_RX.test(file)) return;
  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) return;
    const key = trimmed.slice(0, eq).replace(/^export\s+/, "").trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!key || !val || PUBLIC_ENV_PREFIX_RX.test(key) || isStrictTemplatePlaceholder(val)) return;
    const ent = isHighEntropySecretCandidate(val);
    const sensitive = SENSITIVE_KEY_RX.test(key) || ent.isSecret;
    const redacted = maskSecretValue(val);
    out.push({
      ruleId: "SEC-ENV-EXPOSED",
      severity: sensitive ? "critical" : "high",
      layer: "committed_env_file",
      confidence: "high",
      title: `Committed environment variable ${key} in ${path.posix.basename(file)}`,
      message: `Real environment file ${file} is tracked in Git with populated variable ${key}=${redacted}. Add .env* to .gitignore and rotate exposed values.`,
      file, line: idx + 1, redacted: `${key}=${redacted}`,
      remediation: "Remove the .env file from Git tracking (`git rm --cached`), add `.env*` to `.gitignore`, and rotate all exposed keys.",
      entropy: ent.entropy || undefined,
    });
  });
}

function scanEntropyLiteralsOnLine(file: string, lineNum: number, lineText: string, out: SecretHit[]): void {
  const literalRx = /["'`]([A-Za-z0-9_+/=.-]{20,220})["'`]/g;
  let m: RegExpExecArray | null;
  while ((m = literalRx.exec(lineText)) !== null) {
    const candidate = m[1];
    if (!candidate) continue;
    const check = isHighEntropySecretCandidate(candidate);
    if (!check.isSecret) continue;
    const redacted = maskSecretValue(candidate);
    out.push({
      ruleId: "SEC-HIGH-ENTROPY", severity: "high", layer: "shannon_entropy", confidence: "medium",
      title: `High-entropy secret literal detected (H=${check.entropy})`,
      message: `String literal (${redacted}) has high randomness (Shannon entropy ${check.entropy} bits/char), strongly indicating a hardcoded API key or token regardless of variable name.`,
      file, line: lineNum, redacted, entropy: check.entropy,
      remediation: "Verify whether this literal is a credential; if so, rotate it immediately and load it via process.env.",
    });
    break;
  }
}

function unwrapFallbackString(expr: ts.Expression): { readonly text: string; readonly pos: number } | null {
  if (ts.isStringLiteralLike(expr)) return { text: expr.text, pos: expr.getStart() };
  if (ts.isAsExpression(expr) || ts.isParenthesizedExpression(expr)) return unwrapFallbackString(expr.expression);
  if (ts.isBinaryExpression(expr) && (expr.operatorToken.kind === ts.SyntaxKind.BarBarToken || expr.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)) {
    return unwrapFallbackString(expr.right);
  }
  return null;
}

function extractSensitiveBinding(node: ts.Node): { readonly name: string; readonly value: string; readonly pos: number } | null {
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
    const val = unwrapFallbackString(node.initializer);
    if (val) return { name: node.name.text, value: val.text, pos: val.pos };
  }
  if (ts.isPropertyAssignment(node) && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))) {
    const val = unwrapFallbackString(node.initializer);
    if (val) return { name: node.name.text, value: val.text, pos: val.pos };
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
    const val = unwrapFallbackString(node.right);
    if (val) {
      const leftText = node.left.getText();
      return { name: leftText.split(".").pop() ?? leftText, value: val.text, pos: val.pos };
    }
  }
  return null;
}

function scanAstContextualSecrets(bundles: readonly ParsedFileBundle[], out: SecretHit[]): void {
  for (const b of bundles) {
    if (b.parseStatus === "skipped" || b.file.isTest) continue;
    const visit = (node: ts.Node) => {
      const hit = extractSensitiveBinding(node);
      if (hit && SENSITIVE_KEY_RX.test(hit.name) && !isSafeNonSecretValue(hit.value)) {
        const line = b.sourceFile.getLineAndCharacterOfPosition(hit.pos).line + 1;
        const redacted = maskSecretValue(hit.value);
        out.push({
          ruleId: "SEC-HARDCODED-CRED", severity: "high", layer: "ast_contextual", confidence: "medium",
          title: `Hardcoded credential assigned to "${hit.name}"`,
          message: `Hardcoded string literal (${redacted}) assigned to sensitive identifier "${hit.name}" in ${b.file.path}:${line}. Move secrets to environment variables.`,
          file: b.file.path, line, redacted,
          remediation: `Replace the hardcoded value for "${hit.name}" with process.env and rotate the exposed credential.`,
        });
      }
      ts.forEachChild(node, visit);
    };
    visit(b.sourceFile);
  }
}

function toFindingRecord(hit: SecretHit): FindingRecord {
  return {
    source_module: 3,
    rule_id: hit.ruleId,
    category: "security_secret",
    severity: hit.severity,
    title: hit.title,
    message: hit.message,
    path: hit.file,
    line_start: hit.line,
    line_end: hit.line,
    estimated: hit.confidence === "medium",
    evidence: {
      detection_layer: hit.layer,
      confidence: hit.confidence,
      redacted_preview: hit.redacted,
      remediation: hit.remediation,
      metric: {
        name: hit.entropy ? "shannon_entropy" : "secret_exposure",
        value: hit.entropy ?? 1,
        threshold: hit.entropy ? 4.25 : 0,
        source: "OWASP ASVS / GitHub Secret Scanning / Shannon Entropy",
      },
    },
  };
}

export function scanRepositorySecrets(repoRoot: string, bundles: readonly ParsedFileBundle[]): readonly FindingRecord[] {
  const hits: SecretHit[] = [];
  const files = collectScannableFiles(repoRoot);

  for (const relPath of files) {
    const isTestFile = /(?:^|\/)(?:__tests__|tests?|fixtures?)\/|\.(?:test|spec)\.[a-z]+$/i.test(relPath);
    let content: string;
    try { content = fs.readFileSync(path.join(repoRoot, relPath), "utf8"); } catch { continue; }
    if (content.includes("\u0000")) continue;
    const lines = content.split(/\r?\n/);

    scanTrackedEnvFile(relPath, lines, hits);
    lines.forEach((lineText, idx) => {
      if (lineText.length > 2000) return;
      scanPatternsOnLine(relPath, idx + 1, lineText, hits);
      if (!isTestFile && !SAFE_ENV_TEMPLATE_RX.test(relPath) && !REAL_ENV_FILE_RX.test(relPath)) {
        scanEntropyLiteralsOnLine(relPath, idx + 1, lineText, hits);
      }
    });
  }

  scanAstContextualSecrets(bundles, hits);

  // Deduplicate by file:line, keeping highest-severity / most-specific layer hit
  const bestByLoc = new Map<string, SecretHit>();
  for (const hit of hits) {
    const key = `${hit.file}:${hit.line}`;
    const prev = bestByLoc.get(key);
    const hitBetter =
      !prev ||
      SEV_RANK[hit.severity] < SEV_RANK[prev.severity] ||
      (SEV_RANK[hit.severity] === SEV_RANK[prev.severity] && (LAYER_RANK[hit.layer] ?? 9) < (LAYER_RANK[prev.layer] ?? 9));
    if (hitBetter) bestByLoc.set(key, hit);
  }

  return [...bestByLoc.values()]
    .sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity] || a.file.localeCompare(b.file) || a.line - b.line)
    .slice(0, 150)
    .map(toFindingRecord);
}
