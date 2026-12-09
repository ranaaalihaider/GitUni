import ts from "typescript";
import type { CodeSymbolRecord } from "@gituni/contracts";
import { computeHalsteadMetrics, computeLocMetrics, computeMaintainabilityIndex } from "./loc-and-halstead.ts";
import { computeClassLcom4 } from "./class-metrics.ts";

export interface FileAstMetrics {
  readonly symbols: readonly CodeSymbolRecord[];
  readonly functionCount: number;
  readonly classCount: number;
  readonly componentCount: number;
  readonly ccAvg: number;
  readonly ccMax: number;
  readonly ccSum: number;
  readonly cognitiveAvg: number;
  readonly cognitiveMax: number;
  readonly maxNesting: number;
  readonly longestFunctionLoc: number;
  readonly maxParams: number;
  readonly maxStatements: number;
  readonly maxNestedCallbacks: number;
  readonly maintainabilityIndex: number;
  readonly anyCount: number;
  readonly tsIgnoreCount: number;
  readonly tsExpectErrorCount: number;
  readonly nonNullCount: number;
  readonly hooksUsed: readonly string[];
  readonly propsCountMax: number;
  readonly lcom4Max: number | null;
  readonly wmcMax: number | null;
}

const LOGICAL_OPS = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken, ts.SyntaxKind.BarBarEqualsToken, ts.SyntaxKind.QuestionQuestionEqualsToken,
]);

interface BodyScoreState {
  cc: number;
  cognitive: number;
  maxNesting: number;
  statements: number;
  maxNestedCallbacks: number;
}

function isFunctionLike(node: ts.Node): node is ts.FunctionLikeDeclaration {
  return ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node);
}

function isLoopNode(node: ts.Node): boolean {
  return ts.isForStatement(node) || ts.isForInStatement(node) || ts.isForOfStatement(node) || ts.isWhileStatement(node) || ts.isDoStatement(node);
}

function getFunctionName(node: ts.FunctionLikeDeclaration): string {
  if (node.name && ts.isIdentifier(node.name)) return node.name.text;
  const p = node.parent;
  if ((ts.isVariableDeclaration(p) || ts.isPropertyAssignment(p)) && ts.isIdentifier(p.name)) return p.name.text;
  return "<anonymous>";
}

function isNestedControl(node: ts.Node): boolean {
  return isLoopNode(node) || ts.isCatchClause(node) || ts.isConditionalExpression(node) || ts.isSwitchStatement(node);
}

function isSimpleBranch(node: ts.Node): boolean {
  const isOptChain = (ts.isPropertyAccessExpression(node) || ts.isCallExpression(node)) && Boolean(node.questionDotToken);
  return ts.isCaseClause(node) || isOptChain || (ts.isParameter(node) && Boolean(node.initializer));
}

function walkIfNode(
  node: ts.IfStatement,
  fn: ts.FunctionLikeDeclaration,
  state: BodyScoreState,
  ctx: { readonly nesting: number; readonly cbDepth: number; readonly prevOp: ts.SyntaxKind | null }
): void {
  state.cc += 1;
  const isElseIf = ts.isIfStatement(node.parent) && node.parent.elseStatement === node;
  state.cognitive += isElseIf ? 1 : 1 + ctx.nesting;
  const nextNest = ctx.nesting + 1;
  state.maxNesting = Math.max(state.maxNesting, nextNest);
  walkBodyNode(node.expression, fn, state, { ...ctx, prevOp: null });
  walkBodyNode(node.thenStatement, fn, state, { nesting: nextNest, cbDepth: ctx.cbDepth, prevOp: null });
  if (!node.elseStatement) return;
  if (!ts.isIfStatement(node.elseStatement)) state.cognitive += 1;
  const elseNest = ts.isIfStatement(node.elseStatement) ? ctx.nesting : nextNest;
  walkBodyNode(node.elseStatement, fn, state, { nesting: elseNest, cbDepth: ctx.cbDepth, prevOp: null });
}

function walkBodyNode(
  node: ts.Node,
  fn: ts.FunctionLikeDeclaration,
  state: BodyScoreState,
  ctx: { readonly nesting: number; readonly cbDepth: number; readonly prevOp: ts.SyntaxKind | null }
): void {
  if (node !== fn && isFunctionLike(node)) {
    const nextCb = ts.isCallExpression(node.parent) ? ctx.cbDepth + 1 : ctx.cbDepth;
    state.maxNestedCallbacks = Math.max(state.maxNestedCallbacks, nextCb);
    if (node.body) walkBodyNode(node.body, fn, state, { nesting: ctx.nesting + 1, cbDepth: nextCb, prevOp: null });
    return;
  }
  if (ts.isStatement(node) && !ts.isBlock(node)) state.statements += 1;
  if (ts.isIfStatement(node)) { walkIfNode(node, fn, state, ctx); return; }
  if (isNestedControl(node)) {
    if (!ts.isSwitchStatement(node)) state.cc += 1;
    state.cognitive += 1 + ctx.nesting;
    const nextNest = ctx.nesting + 1;
    state.maxNesting = Math.max(state.maxNesting, nextNest);
    ts.forEachChild(node, (c) => walkBodyNode(c, fn, state, { nesting: nextNest, cbDepth: ctx.cbDepth, prevOp: null }));
    return;
  }
  if (ts.isBinaryExpression(node) && LOGICAL_OPS.has(node.operatorToken.kind)) {
    state.cc += 1;
    const op = node.operatorToken.kind;
    if (op !== ctx.prevOp) state.cognitive += 1;
    walkBodyNode(node.left, fn, state, { ...ctx, prevOp: op });
    walkBodyNode(node.right, fn, state, { ...ctx, prevOp: op });
    return;
  }
  if (isSimpleBranch(node)) state.cc += 1;
  if ((ts.isBreakStatement(node) || ts.isContinueStatement(node)) && node.label) state.cognitive += 1;
  ts.forEachChild(node, (c) => walkBodyNode(c, fn, state, { ...ctx, prevOp: null }));
}

function scoreFunctionBody(fn: ts.FunctionLikeDeclaration, sf: ts.SourceFile) {
  const state: BodyScoreState = { cc: 1, cognitive: 0, maxNesting: 0, statements: 0, maxNestedCallbacks: 0 };
  for (const p of fn.parameters) if (p.initializer) state.cc += 1;
  if (fn.body) walkBodyNode(fn.body, fn, state, { nesting: 0, cbDepth: 0, prevOp: null });
  const start = sf.getLineAndCharacterOfPosition(fn.getStart(sf));
  const end = sf.getLineAndCharacterOfPosition(fn.getEnd());
  return { ...state, startLine: start.line + 1, endLine: end.line + 1, startCol: start.character, loc: end.line - start.line + 1, params: fn.parameters.length };
}

function isExportedNode(node: ts.Node): boolean {
  if (ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) return true;
  const p = node.parent;
  const stmt = ts.isVariableDeclaration(p) && p.parent && ts.isVariableDeclarationList(p.parent) ? p.parent.parent : null;
  return Boolean(stmt && ts.canHaveModifiers(stmt) && ts.getModifiers(stmt)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
}

function buildClassSymbol(filePath: string, node: ts.ClassDeclaration, sf: ts.SourceFile) {
  const clsName = node.name?.text ?? "<anonymous>";
  const { lcom4, members } = computeClassLcom4(node);
  let wmc = 0;
  for (const m of node.members) if (ts.isMethodDeclaration(m)) wmc += scoreFunctionBody(m, sf).cc;
  const heritage = node.heritageClauses ?? [];
  const ext = heritage.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword);
  const impl = heritage.find((h) => h.token === ts.SyntaxKind.ImplementsKeyword);
  const start = sf.getLineAndCharacterOfPosition(node.getStart(sf));
  const end = sf.getLineAndCharacterOfPosition(node.getEnd());
  const symbol: CodeSymbolRecord = {
    path: filePath, kind: "class", name: clsName, start_line: start.line + 1, end_line: end.line + 1, start_col: start.character,
    exported: isExportedNode(node), loc: end.line - start.line + 1, cc: Math.max(1, wmc), cognitive: 0, params: 0, statements: 0,
    max_nesting: 0, parent_symbol: null, extends_name: ext?.types[0]?.expression.getText(sf) ?? null,
    implements_names: impl ? impl.types.map((t) => t.expression.getText(sf)) : [], members,
  };
  return { clsName, lcom4, wmc, symbol };
}

function collectRefTypeNames(typeNode: ts.TypeNode | undefined, sf: ts.SourceFile): string[] {
  if (!typeNode) return [];
  const names = new Set<string>();
  function walk(n: ts.Node): void {
    if (ts.isTypeReferenceNode(n)) {
      const txt = n.typeName.getText(sf).split(".").pop()?.trim();
      if (txt && /^[A-Z]/.test(txt)) names.add(txt);
    }
    ts.forEachChild(n, walk);
  }
  walk(typeNode);
  return [...names];
}

function collectInterfaceMembers(node: ts.InterfaceDeclaration, sf: ts.SourceFile): ReadonlyArray<Record<string, unknown>> {
  const members: Array<Record<string, unknown>> = [];
  for (const m of node.members) {
    if (ts.isPropertySignature(m) && m.name && ts.isIdentifier(m.name)) {
      members.push({ name: m.name.text, kind: "field", visibility: "public", refTypes: collectRefTypeNames(m.type, sf) });
    } else if (ts.isMethodSignature(m) && m.name && ts.isIdentifier(m.name)) {
      members.push({ name: m.name.text, kind: "method", visibility: "public", refTypes: collectRefTypeNames(m.type, sf) });
    }
  }
  return members.slice(0, 24);
}

function buildTypeSymbol(filePath: string, node: ts.InterfaceDeclaration | ts.TypeAliasDeclaration | ts.EnumDeclaration, sf: ts.SourceFile): CodeSymbolRecord {
  const start = sf.getLineAndCharacterOfPosition(node.getStart(sf));
  const end = sf.getLineAndCharacterOfPosition(node.getEnd());
  const ext = ts.isInterfaceDeclaration(node) ? node.heritageClauses?.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword) : undefined;
  const members = ts.isInterfaceDeclaration(node) ? collectInterfaceMembers(node, sf) : [];
  return {
    path: filePath, kind: ts.isInterfaceDeclaration(node) ? "interface" : ts.isTypeAliasDeclaration(node) ? "type" : "enum",
    name: node.name.text, start_line: start.line + 1, end_line: end.line + 1, start_col: start.character,
    exported: isExportedNode(node), loc: end.line - start.line + 1, cc: 1, cognitive: 0, params: 0, statements: 0,
    max_nesting: 0, parent_symbol: null, extends_name: ext?.types[0]?.expression.getText(sf) ?? null, implements_names: [], members,
  };
}

function buildFunctionSymbol(filePath: string, node: ts.FunctionLikeDeclaration, sf: ts.SourceFile, currentClass: string | null) {
  const name = getFunctionName(node);
  const s = scoreFunctionBody(node, sf);
  const bodyText = node.getText(sf);
  const fnLoc = computeLocMetrics(bodyText);
  const fnMi = computeMaintainabilityIndex(computeHalsteadMetrics(bodyText).volume, s.cc, fnLoc.sloc);
  const isComponent = /^[A-Z]/.test(name) && /<[A-Za-z>]/.test(bodyText);
  const firstParam = node.parameters[0];
  const propsCount = !firstParam ? 0 : ts.isObjectBindingPattern(firstParam.name) ? firstParam.name.elements.length : firstParam.type && ts.isTypeLiteralNode(firstParam.type) ? firstParam.type.members.length : 1;
  const symbol: CodeSymbolRecord = {
    path: filePath, kind: ts.isMethodDeclaration(node) ? "method" : isComponent ? "component" : /^use[A-Z]/.test(name) ? "hook" : "function",
    name, start_line: s.startLine, end_line: s.endLine, start_col: s.startCol, exported: isExportedNode(node),
    loc: s.loc, cc: s.cc, cognitive: s.cognitive, params: s.params, statements: s.statements, max_nesting: s.maxNesting,
    parent_symbol: currentClass, extends_name: null, implements_names: [], members: [],
  };
  return { s, fnMi, sloc: Math.max(1, fnLoc.sloc), isComponent, propsCount, symbol };
}

function summarizeAstMetrics(
  sourceText: string,
  symbols: readonly CodeSymbolRecord[],
  funcs: ReadonlyArray<{ readonly cc: number; readonly cognitive: number; readonly loc: number; readonly mi: number; readonly sloc: number }>,
  state: { readonly hooks: ReadonlySet<string>; readonly acc: { readonly classCount: number; readonly componentCount: number; readonly anyCount: number; readonly nonNullCount: number; readonly maxNesting: number; readonly maxParams: number; readonly maxStatements: number; readonly maxNestedCallbacks: number; readonly propsCountMax: number; readonly lcom4Max: number | null; readonly wmcMax: number | null } }
): FileAstMetrics {
  const fnCount = funcs.length;
  const ccSum = funcs.reduce((a, b) => a + b.cc, 0);
  const totalFnSloc = funcs.reduce((a, b) => a + b.sloc, 0);
  const fileLoc = computeLocMetrics(sourceText);
  const weightedMi = fnCount > 0 && totalFnSloc > 0
    ? Number((funcs.reduce((a, b) => a + b.mi * b.sloc, 0) / totalFnSloc).toFixed(2))
    : computeMaintainabilityIndex(computeHalsteadMetrics(sourceText).volume, 1, fileLoc.sloc);
  const { acc } = state;
  return {
    symbols, functionCount: fnCount, classCount: acc.classCount, componentCount: acc.componentCount,
    ccAvg: fnCount > 0 ? Number((ccSum / fnCount).toFixed(2)) : 0, ccMax: fnCount > 0 ? Math.max(...funcs.map((f) => f.cc)) : 0, ccSum,
    cognitiveAvg: fnCount > 0 ? Number((funcs.reduce((a, b) => a + b.cognitive, 0) / fnCount).toFixed(2)) : 0,
    cognitiveMax: fnCount > 0 ? Math.max(...funcs.map((f) => f.cognitive)) : 0,
    maxNesting: acc.maxNesting, longestFunctionLoc: fnCount > 0 ? Math.max(...funcs.map((f) => f.loc)) : 0,
    maxParams: acc.maxParams, maxStatements: acc.maxStatements, maxNestedCallbacks: acc.maxNestedCallbacks,
    maintainabilityIndex: weightedMi, anyCount: acc.anyCount,
    tsIgnoreCount: (sourceText.match(/@ts-ignore\b/g) ?? []).length,
    tsExpectErrorCount: (sourceText.match(/@ts-expect-error\b/g) ?? []).length,
    nonNullCount: acc.nonNullCount, hooksUsed: [...state.hooks].sort(), propsCountMax: acc.propsCountMax,
    lcom4Max: acc.lcom4Max, wmcMax: acc.wmcMax,
  };
}

export function analyzeFileAst(filePath: string, sourceFile: ts.SourceFile, sourceText: string): FileAstMetrics {
  const symbols: CodeSymbolRecord[] = [];
  const hooks = new Set<string>();
  const funcs: Array<{ readonly cc: number; readonly cognitive: number; readonly loc: number; readonly mi: number; readonly sloc: number }> = [];
  const acc = { classCount: 0, componentCount: 0, anyCount: 0, nonNullCount: 0, maxNesting: 0, maxParams: 0, maxStatements: 0, maxNestedCallbacks: 0, propsCountMax: 0, lcom4Max: null as number | null, wmcMax: null as number | null };

  function visit(node: ts.Node, currentClass: string | null): void {
    if (node.kind === ts.SyntaxKind.AnyKeyword) acc.anyCount += 1;
    if (ts.isNonNullExpression(node)) acc.nonNullCount += 1;
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && /^use[A-Z]/.test(node.expression.text)) hooks.add(node.expression.text);
    if (ts.isClassDeclaration(node)) {
      acc.classCount += 1;
      const c = buildClassSymbol(filePath, node, sourceFile);
      acc.lcom4Max = acc.lcom4Max === null ? c.lcom4 : Math.max(acc.lcom4Max, c.lcom4);
      acc.wmcMax = acc.wmcMax === null ? c.wmc : Math.max(acc.wmcMax, c.wmc);
      symbols.push(c.symbol);
      ts.forEachChild(node, (ch) => visit(ch, c.clsName));
      return;
    }
    if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node)) symbols.push(buildTypeSymbol(filePath, node, sourceFile));
    if (isFunctionLike(node)) {
      const f = buildFunctionSymbol(filePath, node, sourceFile, currentClass);
      if (f.isComponent) { acc.componentCount += 1; acc.propsCountMax = Math.max(acc.propsCountMax, f.propsCount); }
      acc.maxNesting = Math.max(acc.maxNesting, f.s.maxNesting);
      acc.maxParams = Math.max(acc.maxParams, f.s.params);
      acc.maxStatements = Math.max(acc.maxStatements, f.s.statements);
      acc.maxNestedCallbacks = Math.max(acc.maxNestedCallbacks, f.s.maxNestedCallbacks);
      funcs.push({ cc: f.s.cc, cognitive: f.s.cognitive, loc: f.s.loc, mi: f.fnMi, sloc: f.sloc });
      symbols.push(f.symbol);
    }
    ts.forEachChild(node, (ch) => visit(ch, currentClass));
  }

  ts.forEachChild(sourceFile, (c) => visit(c, null));
  return summarizeAstMetrics(sourceText, symbols, funcs, { hooks, acc });
}
