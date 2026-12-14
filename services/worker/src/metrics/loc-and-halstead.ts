import ts from "typescript";

export interface LocMetrics {
  readonly loc: number;
  readonly sloc: number;
  readonly commentLines: number;
  readonly blankLines: number;
  readonly commentRatio: number;
}

export interface HalsteadMetrics {
  readonly n1: number;
  readonly n2: number;
  readonly N1: number;
  readonly N2: number;
  readonly volume: number;
  readonly difficulty: number;
  readonly effort: number;
}

export function computeLocMetrics(sourceText: string): LocMetrics {
  if (!sourceText) {
    return { loc: 0, sloc: 0, commentLines: 0, blankLines: 0, commentRatio: 0 };
  }
  const lines = sourceText.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  let blankLines = 0;
  let commentLines = 0;
  let inBlock = false;

  for (const raw of lines) {
    let trimmed = raw.trim();
    if (trimmed === "") {
      blankLines += 1;
      continue;
    }
    while (inBlock || trimmed.startsWith("/*")) {
      const end = trimmed.indexOf("*/", inBlock ? 0 : 2);
      inBlock = end < 0;
      if (inBlock) break;
      trimmed = trimmed.slice(end + 2).trimStart();
    }
    if (inBlock || !trimmed || trimmed.startsWith("//")) commentLines += 1;
  }
  const loc = lines.length;
  const sloc = Math.max(0, loc - blankLines - commentLines);
  return {
    loc,
    sloc,
    commentLines,
    blankLines,
    commentRatio: loc > 0 ? Number((commentLines / loc).toFixed(4)) : 0,
  };
}

function isOperandToken(kind: ts.SyntaxKind): boolean {
  return (
    kind === ts.SyntaxKind.Identifier ||
    kind === ts.SyntaxKind.NumericLiteral ||
    kind === ts.SyntaxKind.BigIntLiteral ||
    kind === ts.SyntaxKind.StringLiteral ||
    kind === ts.SyntaxKind.NoSubstitutionTemplateLiteral ||
    kind === ts.SyntaxKind.TemplateHead ||
    kind === ts.SyntaxKind.TemplateMiddle ||
    kind === ts.SyntaxKind.TemplateTail ||
    kind === ts.SyntaxKind.RegularExpressionLiteral ||
    kind === ts.SyntaxKind.TrueKeyword ||
    kind === ts.SyntaxKind.FalseKeyword ||
    kind === ts.SyntaxKind.NullKeyword
  );
}

function isIgnoredPunctuator(kind: ts.SyntaxKind): boolean {
  return (
    kind === ts.SyntaxKind.SemicolonToken ||
    kind === ts.SyntaxKind.CommaToken ||
    kind === ts.SyntaxKind.CloseParenToken ||
    kind === ts.SyntaxKind.CloseBracketToken ||
    kind === ts.SyntaxKind.CloseBraceToken
  );
}

export function computeHalsteadMetrics(sourceText: string): HalsteadMetrics {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.JSX, sourceText);
  const ops = new Set<string>();
  const operands = new Set<string>();
  let N1 = 0;
  let N2 = 0;

  let token = scanner.scan();
  while (token !== ts.SyntaxKind.EndOfFileToken) {
    if (isOperandToken(token)) {
      operands.add(scanner.getTokenText());
      N2 += 1;
    } else if (!isIgnoredPunctuator(token)) {
      ops.add(ts.SyntaxKind[token] ?? String(token));
      N1 += 1;
    }
    token = scanner.scan();
  }

  const n1 = ops.size;
  const n2 = operands.size;
  const n = n1 + n2;
  const N = N1 + N2;
  const volume = n > 0 && N > 0 ? N * Math.log2(n) : 0;
  const difficulty = n2 > 0 ? (n1 / 2) * (N2 / n2) : 0;
  const effort = difficulty * volume;

  return {
    n1,
    n2,
    N1,
    N2,
    volume: Number(volume.toFixed(2)),
    difficulty: Number(difficulty.toFixed(2)),
    effort: Number(effort.toFixed(2)),
  };
}

export function computeMaintainabilityIndex(
  halsteadVolume: number,
  cyclomatic: number,
  sloc: number
): number {
  const safeV = Math.max(1, halsteadVolume);
  const safeSloc = Math.max(1, sloc);
  const raw = 171 - 5.2 * Math.log(safeV) - 0.23 * cyclomatic - 16.2 * Math.log(safeSloc);
  const normalized = Math.max(0, Math.min(100, (raw * 100) / 171));
  return Number(normalized.toFixed(2));
}
