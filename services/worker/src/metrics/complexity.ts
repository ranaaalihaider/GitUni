import ts from "typescript";
import type { CodeSymbolRecord } from "@gituni/contracts";
import { computeHalsteadMetrics, computeLocMetrics, computeMaintainabilityIndex } from "./loc-and-halstead.ts";
import {
  buildDefaultObjectModuleSymbol,
  buildObjectModuleSymbol,
  buildTypeSymbol,
  collectAstRefTypes,
  compactTypeText,
  computeClassLcom4,
  formatCallableParams,
  isExportedAstNode,
} from "./class-metrics.ts";

export interface FileAstMetrics {
  readonly symbols: readonly CodeSymbolRecord[];
  readonly functionCount: number;
  readonly classCount: number;
  readonly componentCount: number;
  readonly ccAvg: number;
  readonly ccMax: number;
  readonly ccSum: number;
  readonly cognitiveSum: number;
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
}

function isFunctionLike(node: ts.Node): node is ts.FunctionLikeDeclaration {
  return ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isMethodDeclaration(node) || ts.isConstructorDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node);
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
  const isOptChain = (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) || ts.isCallExpression(node)) && Boolean(node.questionDotToken);
  return ts.isCaseClause(node) || isOptChain || (ts.isParameter(node) && Boolean(node.initializer));
}

function walkIfNode(
  node: ts.IfStatement,
  fn: ts.FunctionLikeDeclaration,
  state: BodyScoreState,
  ctx: { readonly nesting: number; readonly prevOp: ts.SyntaxKind | null }
): void {
  state.cc += 1;
  const isElseIf = ts.isIfStatement(node.parent) && node.parent.elseStatement === node;
  state.cognitive += isElseIf ? 1 : 1 + ctx.nesting;
  const nextNest = ctx.nesting + 1;
  state.maxNesting = Math.max(state.maxNesting, nextNest);
  walkBodyNode(node.expression, fn, state, { ...ctx, prevOp: null });
  walkBodyNode(node.thenStatement, fn, state, { nesting: nextNest, prevOp: null });
  if (!node.elseStatement) return;
  if (!ts.isIfStatement(node.elseStatement)) state.cognitive += 1;
  const elseNest = ts.isIfStatement(node.elseStatement) ? ctx.nesting : nextNest;
  walkBodyNode(node.elseStatement, fn, state, { nesting: elseNest, prevOp: null });
}

function walkBodyNode(
  node: ts.Node,
  fn: ts.FunctionLikeDeclaration,
  state: BodyScoreState,
  ctx: { readonly nesting: number; readonly prevOp: ts.SyntaxKind | null }
): void {
  if (node !== fn && isFunctionLike(node)) {
    // The outer AST visitor scores each nested function independently.
    return;
  }
  if (ts.isStatement(node) && !ts.isBlock(node)) state.statements += 1;
  if (ts.isIfStatement(node)) { walkIfNode(node, fn, state, ctx); return; }
  if (isNestedControl(node)) {
    if (!ts.isSwitchStatement(node)) state.cc += 1;
    state.cognitive += 1 + ctx.nesting;
    const nextNest = ctx.nesting + 1;
    state.maxNesting = Math.max(state.maxNesting, nextNest);
    ts.forEachChild(node, (c) => walkBodyNode(c, fn, state, { nesting: nextNest, prevOp: null }));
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
  const state: BodyScoreState = { cc: 1, cognitive: 0, maxNesting: 0, statements: 0 };
  for (const p of fn.parameters) walkBodyNode(p, fn, state, { nesting: 0, prevOp: null });
  if (fn.body) walkBodyNode(fn.body, fn, state, { nesting: 0, prevOp: null });
  const start = sf.getLineAndCharacterOfPosition(fn.getStart(sf));
  const end = sf.getLineAndCharacterOfPosition(fn.getEnd());
  return { ...state, startLine: start.line + 1, endLine: end.line + 1, startCol: start.character, loc: end.line - start.line + 1, params: fn.parameters.length };
}

function buildClassSymbol(filePath: string, node: ts.ClassDeclaration, sf: ts.SourceFile) {
  const clsName = node.name?.text ?? "<anonymous>";
  const { lcom4, members } = computeClassLcom4(node, sf);
  let wmc = 0;
  for (const m of node.members) if (ts.isMethodDeclaration(m) && m.body) wmc += scoreFunctionBody(m, sf).cc;
  const heritage = node.heritageClauses ?? [];
  const ext = heritage.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword);
  const impl = heritage.find((h) => h.token === ts.SyntaxKind.ImplementsKeyword);
  const start = sf.getLineAndCharacterOfPosition(node.getStart(sf));
  const end = sf.getLineAndCharacterOfPosition(node.getEnd());
  const symbol: CodeSymbolRecord = {
    path: filePath, kind: "class", name: clsName, start_line: start.line + 1, end_line: end.line + 1, start_col: start.character,
    exported: isExportedAstNode(node), loc: end.line - start.line + 1, cc: Math.max(1, wmc), cognitive: 0, params: 0, statements: 0,
    max_nesting: 0, parent_symbol: null, extends_name: ext?.types[0]?.expression.getText(sf) ?? null,
    implements_names: impl ? impl.types.map((t) => t.expression.getText(sf)) : [], members,
  };
  return { clsName, lcom4, wmc, symbol };
}

function buildFunctionSymbol(filePath: string, node: ts.FunctionLikeDeclaration, sf: ts.SourceFile, currentClass: string | null) {
  const name = getFunctionName(node);
  const s = scoreFunctionBody(node, sf);
  const bodyText = node.getText(sf);
  const fnLoc = computeLocMetrics(bodyText);
  const fnMi = computeMaintainabilityIndex(computeHalsteadMetrics(bodyText).volume, s.cc, fnLoc.sloc);
  const isJsxFile = filePath.endsWith(".tsx") || filePath.endsWith(".jsx");
  const isComponent = isJsxFile && /^[A-Z]/.test(name) && /<[A-Za-z>]/.test(bodyText);
  const { paramSig, refTypes: pRefs } = formatCallableParams(node.parameters, sf);
  const rRefs = collectAstRefTypes(node.type, sf);
  const fnMembers = [{ name, kind: "signature", paramSig, typeText: compactTypeText(node.type, sf), refTypes: [...new Set([...pRefs, ...rRefs])] }];
  const firstParam = node.parameters[0];
  const propsCount = !firstParam ? 0 : ts.isObjectBindingPattern(firstParam.name) ? firstParam.name.elements.length : firstParam.type && ts.isTypeLiteralNode(firstParam.type) ? firstParam.type.members.length : 1;
  const symbol: CodeSymbolRecord = {
    path: filePath, kind: ts.isMethodDeclaration(node) ? "method" : isComponent ? "component" : /^use[A-Z]/.test(name) ? "hook" : "function",
    name, start_line: s.startLine, end_line: s.endLine, start_col: s.startCol, exported: isExportedAstNode(node),
    loc: s.loc, cc: s.cc, cognitive: s.cognitive, params: s.params, statements: s.statements, max_nesting: s.maxNesting,
    parent_symbol: currentClass, extends_name: null, implements_names: [], members: fnMembers,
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
  const cognitiveSum = funcs.reduce((a, b) => a + b.cognitive, 0);
  const totalFnSloc = funcs.reduce((a, b) => a + b.sloc, 0);
  const fileLoc = computeLocMetrics(sourceText);
  const weightedMi = fnCount > 0 && totalFnSloc > 0
    ? Number((funcs.reduce((a, b) => a + b.mi * b.sloc, 0) / totalFnSloc).toFixed(2))
    : computeMaintainabilityIndex(computeHalsteadMetrics(sourceText).volume, 1, fileLoc.sloc);
  const { acc } = state;
  return {
    symbols, functionCount: fnCount, classCount: acc.classCount, componentCount: acc.componentCount,
    ccAvg: fnCount > 0 ? Number((ccSum / fnCount).toFixed(2)) : 0, ccMax: fnCount > 0 ? Math.max(...funcs.map((f) => f.cc)) : 0, ccSum,
    cognitiveSum, cognitiveAvg: fnCount > 0 ? Number((cognitiveSum / fnCount).toFixed(2)) : 0,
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

function hasImplementation(node: ts.Node): node is ts.FunctionLikeDeclaration {
  return isFunctionLike(node) && Boolean(node.body);
}

function isCallback(node: ts.FunctionLikeDeclaration) {
  return ts.isCallExpression(node.parent) && node.parent.expression !== node;
}

export function analyzeFileAst(filePath: string, sourceFile: ts.SourceFile, sourceText: string): FileAstMetrics {
  const symbols: CodeSymbolRecord[] = [];
  const hooks = new Set<string>();
  const funcs: Array<{ readonly cc: number; readonly cognitive: number; readonly loc: number; readonly mi: number; readonly sloc: number }> = [];
  const acc = { classCount: 0, componentCount: 0, anyCount: 0, nonNullCount: 0, maxNesting: 0, maxParams: 0, maxStatements: 0, maxNestedCallbacks: 0, propsCountMax: 0, lcom4Max: null as number | null, wmcMax: null as number | null };

  function visit(node: ts.Node, currentClass: string | null, callbackDepth = 0): void {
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
    if (ts.isVariableDeclaration(node)) {
      const objSym = buildObjectModuleSymbol(filePath, node, sourceFile);
      if (objSym) symbols.push(objSym);
    }
    if (ts.isExportAssignment(node)) {
      const defSym = buildDefaultObjectModuleSymbol(filePath, node, sourceFile);
      if (defSym) symbols.push(defSym);
    }
    if (hasImplementation(node)) {
      if (isCallback(node)) callbackDepth++;
      const f = buildFunctionSymbol(filePath, node, sourceFile, currentClass);
      if (f.isComponent) { acc.componentCount += 1; acc.propsCountMax = Math.max(acc.propsCountMax, f.propsCount); }
      acc.maxNesting = Math.max(acc.maxNesting, f.s.maxNesting);
      acc.maxParams = Math.max(acc.maxParams, f.s.params);
      acc.maxStatements = Math.max(acc.maxStatements, f.s.statements);
      acc.maxNestedCallbacks = Math.max(acc.maxNestedCallbacks, callbackDepth);
      funcs.push({ cc: f.s.cc, cognitive: f.s.cognitive, loc: f.s.loc, mi: f.fnMi, sloc: f.sloc });
      symbols.push(f.symbol);
    }
    ts.forEachChild(node, (ch) => visit(ch, currentClass, callbackDepth));
  }

  ts.forEachChild(sourceFile, (c) => visit(c, null));
  return summarizeAstMetrics(sourceText, symbols, funcs, { hooks, acc });
}
