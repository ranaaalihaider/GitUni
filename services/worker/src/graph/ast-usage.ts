import ts from "typescript";
import type { ExtractedSchemaResult } from "../schema/extract-schema.ts";
import {
  BAAS_PACKAGES,
  DIRECT_DB_PACKAGES,
  SERVER_ONLY_PACKAGES,
  VALIDATION_PACKAGES,
  type AuxiliaryNodeSpec,
  type RawRelationshipEdge,
  type RawUnresolvedItem,
} from "./types.ts";
import { matchApiUrlToRoutes, type ApiRouteEntry } from "./routes-and-folders.ts";

export interface LocalBinding {
  readonly localName: string;
  readonly exportedName: string;
  readonly targetFile: string | null;
  readonly packageName: string | null;
  readonly isTypeOnly: boolean;
  readonly isDbPackage: boolean;
  readonly isBaasPackage: boolean;
}

export interface FileUsageContext {
  readonly filePath: string;
  readonly sf: ts.SourceFile;
  readonly bindings: ReadonlyMap<string, LocalBinding>;
  readonly serverActionFiles: ReadonlySet<string>;
  readonly contextDefiningFiles: ReadonlySet<string>;
  readonly dbExportingFiles: ReadonlySet<string>;
  readonly browserFactories: ReadonlySet<string>;
  readonly apiRoutes: readonly ApiRouteEntry[];
  readonly schemaEntityMap: ReadonlyMap<string, { readonly orm: string; readonly name: string }>;
  readonly auxNodes: Map<string, AuxiliaryNodeSpec>;
  readonly edges: RawRelationshipEdge[];
  readonly unresolved: RawUnresolvedItem[];
}

const AXIOS_METHODS = new Set(["get", "post", "put", "patch", "delete", "request"]);
const DB_METHODS = new Set([
  "findMany", "findFirst", "findUnique", "create", "update", "delete", "upsert", "count",
  "select", "insert", "from", "rpc", "query", "execute", "find", "findOne", "save", "aggregate",
]);

function lineOf(sf: ts.SourceFile, node: ts.Node): number {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

function extractUrlPattern(expr: ts.Expression): { readonly literal: string | null; readonly dynamic: boolean } {
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
    return { literal: expr.text, dynamic: false };
  }
  if (ts.isTemplateExpression(expr)) {
    const parts = [expr.head.text];
    for (const span of expr.templateSpans) {
      parts.push("*", span.literal.text);
    }
    return { literal: parts.join(""), dynamic: true };
  }
  return { literal: null, dynamic: true };
}

function handleApiCallExpr(node: ts.CallExpression, ctx: FileUsageContext): boolean {
  const isFetch = ts.isIdentifier(node.expression) && node.expression.text === "fetch";
  const isAxios =
    ts.isPropertyAccessExpression(node.expression) &&
    ts.isIdentifier(node.expression.expression) &&
    node.expression.expression.text === "axios" &&
    AXIOS_METHODS.has(node.expression.name.text);
  if (!isFetch && !isAxios) return false;
  const firstArg = node.arguments[0];
  if (!firstArg) return true;
  const { literal } = extractUrlPattern(firstArg);
  const line = lineOf(ctx.sf, node);
  if (!literal) {
    ctx.unresolved.push({
      sourceId: ctx.filePath, kind: "api_call_unmatched", expressionText: firstArg.getText(ctx.sf).slice(0, 120),
      reason: "Non-literal API request URL cannot be statically matched to a route handler.", file: ctx.filePath, line,
    });
    return true;
  }
  if (!/^\/api(?:\/|[?#]|$)/.test(literal)) return true;
  const matches = matchApiUrlToRoutes(literal, ctx.apiRoutes);
  if (matches.length === 1) {
    ctx.edges.push({
      sourceId: ctx.filePath, targetId: matches[0]!.filePath, type: "api_call",
      isTypeOnly: false, isDynamic: false, viaBarrel: false,
      evidence: { file: ctx.filePath, line }, meta: { route: matches[0]!.pattern, rawUrl: literal.slice(0, 100) },
    });
  } else {
    ctx.unresolved.push({
      sourceId: ctx.filePath, kind: matches.length === 0 ? "api_call_unmatched" : "api_call_ambiguous",
      expressionText: literal.slice(0, 120),
      reason: matches.length === 0 ? `No route handler matched '${literal.slice(0, 80)}'.` : `Multiple routes matched '${literal.slice(0, 80)}'.`,
      file: ctx.filePath, line,
    });
  }
  return true;
}

function registerDbAccess(ctx: FileUsageContext, info: { readonly orm: string; readonly modelHint: string | null; readonly op: string; readonly line: number }): void {
  const matched = info.modelHint ? ctx.schemaEntityMap.get(info.modelHint.toLowerCase()) : undefined;
  const targetId = matched ? `db:${matched.orm}:${matched.name}` : info.modelHint ? `db:${info.orm}:${info.modelHint}` : `db:${info.orm}:client`;
  const label = matched ? matched.name : info.modelHint ?? `${info.orm}:client`;
  if (!ctx.auxNodes.has(targetId)) ctx.auxNodes.set(targetId, { id: targetId, kind: "db_model", label });
  ctx.edges.push({
    sourceId: ctx.filePath, targetId, type: "db_access", isTypeOnly: false, isDynamic: false, viaBarrel: false,
    evidence: { file: ctx.filePath, line: info.line }, meta: { orm: info.orm, operation: info.op, model: label },
  });
}

function getRootIdentifier(expr: ts.Expression): string | null {
  let cur: ts.Expression = expr;
  while (ts.isPropertyAccessExpression(cur) || ts.isCallExpression(cur)) {
    cur = ts.isPropertyAccessExpression(cur) ? cur.expression : cur.expression;
  }
  return ts.isIdentifier(cur) ? cur.text : null;
}

function handleIdentifierCall(node: ts.CallExpression, fnName: string, line: number, ctx: FileUsageContext): void {
  if (fnName === "useContext" && node.arguments[0] && ts.isIdentifier(node.arguments[0])) {
    const b = ctx.bindings.get(node.arguments[0].text);
    if (b?.targetFile && ctx.contextDefiningFiles.has(b.targetFile)) {
      ctx.edges.push({ sourceId: ctx.filePath, targetId: b.targetFile, type: "context_use", isTypeOnly: false, isDynamic: false, viaBarrel: false, evidence: { file: ctx.filePath, line }, meta: { role: "consumer" } });
    }
    return;
  }
  const binding = ctx.bindings.get(fnName);
  if (!binding?.targetFile || binding.isTypeOnly) return;
  const type = ctx.serverActionFiles.has(binding.targetFile) ? "server_action_call" : /^use[A-Z]/.test(fnName) ? "uses_hook" : "calls";
  ctx.edges.push({ sourceId: ctx.filePath, targetId: binding.targetFile, type, isTypeOnly: false, isDynamic: false, viaBarrel: false, evidence: { file: ctx.filePath, line } });
}

function databaseKind(binding: LocalBinding, ctx: FileUsageContext) {
  if (binding.isBaasPackage || (binding.targetFile && ctx.browserFactories.has(binding.targetFile))) return "supabase";
  if (binding.packageName?.includes("prisma")) return "prisma";
  return binding.packageName?.includes("drizzle") ? "drizzle" : "db";
}

function handlePropertyCall(node: ts.CallExpression, propExpr: ts.PropertyAccessExpression, line: number, ctx: FileUsageContext): void {
  const method = propExpr.name.text;
  const rootName = getRootIdentifier(propExpr);
  const binding = rootName ? ctx.bindings.get(rootName) : undefined;
  if (!binding) return;
  if (method === "bind" && binding.targetFile && ctx.serverActionFiles.has(binding.targetFile) && !binding.isTypeOnly) {
    ctx.edges.push({ sourceId: ctx.filePath, targetId: binding.targetFile, type: "server_action_call", isTypeOnly: false,
      isDynamic: false, viaBarrel: false, evidence: { file: ctx.filePath, line }, meta: { bound: true } });
    return;
  }
  const isDb = binding.isDbPackage || binding.isBaasPackage || Boolean(binding.targetFile && ctx.dbExportingFiles.has(binding.targetFile));
  if (isDb && DB_METHODS.has(method)) {
    const orm = databaseKind(binding, ctx);
    const midModel = ts.isPropertyAccessExpression(propExpr.expression) ? propExpr.expression.name.text : null;
    const argTable = method === "from" && node.arguments[0] && ts.isStringLiteral(node.arguments[0]) ? node.arguments[0].text : null;
    registerDbAccess(ctx, { orm, modelHint: argTable ?? midModel, op: method, line });
  } else if (binding.targetFile && !binding.isTypeOnly) {
    ctx.edges.push({ sourceId: ctx.filePath, targetId: binding.targetFile, type: "calls", isTypeOnly: false, isDynamic: false, viaBarrel: false, evidence: { file: ctx.filePath, line } });
  }
}

function handleCallExpression(node: ts.CallExpression, ctx: FileUsageContext): void {
  const line = lineOf(ctx.sf, node);
  const arg0 = node.arguments[0];
  if (node.expression.kind === ts.SyntaxKind.ImportKeyword && arg0 && !ts.isStringLiteral(arg0)) {
    ctx.unresolved.push({ sourceId: ctx.filePath, kind: "dynamic_import_nonliteral", expressionText: arg0.getText(ctx.sf).slice(0, 120), reason: "Non-literal dynamic import() cannot be resolved statically.", file: ctx.filePath, line });
    return;
  }
  if (ts.isIdentifier(node.expression) && node.expression.text === "require" && arg0 && !ts.isStringLiteral(arg0)) {
    ctx.unresolved.push({ sourceId: ctx.filePath, kind: "require_nonliteral", expressionText: arg0.getText(ctx.sf).slice(0, 120), reason: "Non-literal require() cannot be resolved statically.", file: ctx.filePath, line });
    return;
  }
  if (handleApiCallExpr(node, ctx)) return;
  if (ts.isIdentifier(node.expression)) handleIdentifierCall(node, node.expression.text, line, ctx);
  else if (ts.isPropertyAccessExpression(node.expression)) handlePropertyCall(node, node.expression, line, ctx);
}

function handleActionProp(node: ts.JsxAttribute, ctx: FileUsageContext) {
  if (!ts.isIdentifier(node.name) || !["action", "formAction"].includes(node.name.text)) return;
  const value = node.initializer;
  if (!value || !ts.isJsxExpression(value) || !value.expression || !ts.isIdentifier(value.expression)) return;
  const binding = ctx.bindings.get(value.expression.text);
  if (!binding?.targetFile || binding.isTypeOnly || !ctx.serverActionFiles.has(binding.targetFile)) return;
  ctx.edges.push({ sourceId: ctx.filePath, targetId: binding.targetFile, type: "server_action_call", isTypeOnly: false,
    isDynamic: false, viaBarrel: false, evidence: { file: ctx.filePath, line: lineOf(ctx.sf, node) }, meta: { form: true } });
}

function handleJsxAndHeritage(node: ts.Node, ctx: FileUsageContext): void {
  const line = lineOf(ctx.sf, node);
  if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
    const tag = node.tagName;
    if (ts.isIdentifier(tag) && /^[A-Z]/.test(tag.text)) {
      const b = ctx.bindings.get(tag.text);
      if (b?.targetFile && !b.isTypeOnly) {
        ctx.edges.push({ sourceId: ctx.filePath, targetId: b.targetFile, type: "renders", isTypeOnly: false, isDynamic: false, viaBarrel: false, evidence: { file: ctx.filePath, line } });
      }
    } else if (ts.isPropertyAccessExpression(tag) && ts.isIdentifier(tag.expression) && tag.name.text === "Provider") {
      const b = ctx.bindings.get(tag.expression.text);
      if (b?.targetFile && ctx.contextDefiningFiles.has(b.targetFile)) {
        ctx.edges.push({ sourceId: ctx.filePath, targetId: b.targetFile, type: "context_use", isTypeOnly: false, isDynamic: false, viaBarrel: false, evidence: { file: ctx.filePath, line }, meta: { role: "provider" } });
      }
    }
    return;
  }
  if (ts.isHeritageClause(node)) {
    const edgeType = node.token === ts.SyntaxKind.ExtendsKeyword ? "extends" : "implements";
    for (const expr of node.types) {
      if (!ts.isIdentifier(expr.expression)) continue;
      const b = ctx.bindings.get(expr.expression.text);
      if (b?.targetFile) {
        ctx.edges.push({ sourceId: ctx.filePath, targetId: b.targetFile, type: edgeType, isTypeOnly: edgeType === "implements", isDynamic: false, viaBarrel: false, evidence: { file: ctx.filePath, line } });
      }
    }
  }
}

export function extractAstUsageEdges(ctx: FileUsageContext): void {
  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node)) handleCallExpression(node, ctx);
    else if (ts.isJsxAttribute(node)) handleActionProp(node, ctx);
    else handleJsxAndHeritage(node, ctx);
    ts.forEachChild(node, visit);
  }
  ts.forEachChild(ctx.sf, visit);
}

const DB_CLIENT_FACTORY_CALLS = new Set([
  "PrismaClient", "Pool", "Client", "Sequelize", "DataSource",
  "drizzle", "createClient", "createServerClient", "createBrowserClient", "createConnection",
]);

function isFactoryResult(node: ts.Expression | undefined, clients: Set<string>): boolean {
  if (!node) return false;
  if (ts.isIdentifier(node)) return clients.has(node.text);
  if (ts.isAwaitExpression(node) || ts.isParenthesizedExpression(node)) return isFactoryResult(node.expression, clients);
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return returnsClient(node.body, clients);
  if (!ts.isNewExpression(node) && !ts.isCallExpression(node)) return false;
  const target = node.expression;
  return DB_CLIENT_FACTORY_CALLS.has(ts.isIdentifier(target) ? target.text : ts.isPropertyAccessExpression(target) ? target.name.text : "");
}

function returnsClient(body: ts.ConciseBody, globals: Set<string>) {
  if (!ts.isBlock(body)) return isFactoryResult(body, globals);
  const locals = new Set(globals);
  for (const statement of body.statements) {
    if (ts.isVariableStatement(statement)) collectClients(statement, locals);
    if (ts.isReturnStatement(statement) && isFactoryResult(statement.expression, locals)) return true;
  }
  return false;
}

function collectClients(stmt: ts.VariableStatement, clients: Set<string>) {
  for (const decl of stmt.declarationList.declarations) {
    if (ts.isIdentifier(decl.name) && isFactoryResult(decl.initializer, clients)) clients.add(decl.name.text);
  }
}

function exportsClient(sf: ts.SourceFile) {
  const clients = new Set<string>();
  for (const stmt of sf.statements) if (ts.isVariableStatement(stmt)) collectClients(stmt, clients);
  for (const stmt of sf.statements) {
    if (ts.isExportAssignment(stmt) && isFactoryResult(stmt.expression, clients)) return true;
    if (ts.isExportDeclaration(stmt) && !stmt.moduleSpecifier && stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
      if (stmt.exportClause.elements.some(e => clients.has((e.propertyName ?? e.name).text))) return true;
    }
    if (!ts.canHaveModifiers(stmt) || !ts.getModifiers(stmt)?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    if (ts.isFunctionDeclaration(stmt) && stmt.body && returnsClient(stmt.body, clients)) return true;
    if (ts.isVariableStatement(stmt) && stmt.declarationList.declarations.some(d => ts.isIdentifier(d.name) && clients.has(d.name.text))) return true;
  }
  return false;
}

export function detectFileSignals(sf: ts.SourceFile, importedPackages: ReadonlySet<string>, runtimePackages?: ReadonlySet<string>): {
  readonly exportsDbClient: boolean;
  readonly usesDirectDbClient: boolean;
  readonly usesBaasClient: boolean;
  readonly browserFactory: boolean;
  readonly hasValidationLib: boolean;
  readonly definesContext: boolean;
  readonly hasJsx: boolean;
  readonly serverOnlyMarkers: readonly string[];
} {
  const rtPkgs = runtimePackages ?? importedPackages;
  const usesDirectDbClient = [...rtPkgs].some((p) => DIRECT_DB_PACKAGES.has(p));
  const usesBaasClient = [...rtPkgs].some((p) => BAAS_PACKAGES.has(p));
  const hasValidationLib = [...importedPackages].some((p) => VALIDATION_PACKAGES.has(p));
  const serverOnlyMarkers = [...rtPkgs].filter((p) => SERVER_ONLY_PACKAGES.has(p)).sort();
  let browserFactory = false;
  let definesContext = false;
  let hasJsx = false;

  function scan(node: ts.Node): void {
    if (usesBaasClient && ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "createBrowserClient") browserFactory = true;
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) hasJsx = true;
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "createContext") definesContext = true;
    if (ts.isPropertyAccessExpression(node) && node.name.text === "createContext") definesContext = true;
    ts.forEachChild(node, scan);
  }
  ts.forEachChild(sf, scan);
  const exportsDbClient = (usesDirectDbClient || usesBaasClient) && exportsClient(sf);
  return { browserFactory, exportsDbClient, usesDirectDbClient, usesBaasClient, hasValidationLib, definesContext, hasJsx, serverOnlyMarkers };
}

export function buildSchemaEntityLookup(schema: ExtractedSchemaResult): Map<string, { readonly orm: string; readonly name: string }> {
  const map = new Map<string, { readonly orm: string; readonly name: string }>();
  for (const e of schema.entities) {
    map.set(e.name.toLowerCase(), { orm: e.orm, name: e.name });
  }
  return map;
}
