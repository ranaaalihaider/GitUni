import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import type { ParseFileStatus } from "@gituni/contracts";
import type { DiscoveredFile } from "../discovery/discover.ts";

export interface RawImportItem {
  readonly specifier: string;
  readonly line: number;
  readonly kind: "static" | "dynamic" | "reexport" | "require";
  readonly syntaxTypeOnly: boolean;
  readonly bindings: readonly string[];
  readonly isSideEffect: boolean;
  readonly isNamespaceOrStar: boolean;
}

export interface ParsedFileBundle {
  readonly file: DiscoveredFile;
  readonly sourceText: string;
  readonly contentHash: string;
  readonly sourceFile: ts.SourceFile;
  readonly parseStatus: ParseFileStatus;
  readonly directive: "use client" | "use server" | "none";
  readonly isBarrel: boolean;
  readonly isEntryPoint: boolean;
  readonly role: string;
  readonly imports: readonly RawImportItem[];
  readonly exportCount: number;
  readonly unusedImportLines: ReadonlyArray<{ readonly name: string; readonly line: number }>;
}

const APP_ENTRY_BASES = new Set([
  "page", "layout", "template", "loading", "error", "global-error",
  "not-found", "default", "route", "sitemap", "robots", "manifest",
  "icon", "apple-icon", "opengraph-image", "twitter-image",
]);

function getLine(sf: ts.SourceFile, pos: number): number {
  return sf.getLineAndCharacterOfPosition(pos).line + 1;
}

function detectDirective(sf: ts.SourceFile): "use client" | "use server" | "none" {
  let hasClient = false;
  let hasServer = false;
  for (const stmt of sf.statements) {
    if (!ts.isExpressionStatement(stmt) || !ts.isStringLiteral(stmt.expression)) break;
    if (stmt.expression.text === "use client") hasClient = true;
    if (stmt.expression.text === "use server") hasServer = true;
  }
  return hasClient ? "use client" : hasServer ? "use server" : "none";
}

function detectRouterRole(filePath: string, base: string): { readonly isEntryPoint: boolean; readonly role: string } | null {
  if (base === "middleware" || base === "proxy") return { isEntryPoint: true, role: "middleware" };
  if (/(^|\/)(src\/)?app\//.test(filePath) && APP_ENTRY_BASES.has(base)) {
    const role = base === "page" ? "page" : base === "layout" || base === "template" ? "layout" : base === "route" ? "route_handler" : "component";
    return { isEntryPoint: true, role };
  }
  if (/(^|\/)(src\/)?pages\//.test(filePath)) {
    if (/(^|\/)(src\/)?pages\/api\//.test(filePath)) return { isEntryPoint: true, role: "route_handler" };
    return { isEntryPoint: true, role: base === "_app" || base === "_document" ? "layout" : "page" };
  }
  return null;
}

function detectEntryPointAndRole(ctx: {
  readonly file: DiscoveredFile;
  readonly directive: string;
  readonly hasComponent: boolean;
  readonly hasHook: boolean;
  readonly onlyTypes: boolean;
}): { readonly isEntryPoint: boolean; readonly role: string } {
  if (ctx.file.isTest) return { isEntryPoint: false, role: "test" };
  if (ctx.file.isConfig) return { isEntryPoint: false, role: "config" };
  const base = path.posix.basename(ctx.file.path, ctx.file.ext);
  const routerHit = detectRouterRole(ctx.file.path, base);
  if (routerHit) return routerHit;
  if (ctx.file.isExecutable) return { isEntryPoint: true, role: "other" };
  if (ctx.directive === "use server") return { isEntryPoint: true, role: "server_action" };
  if (ctx.hasHook && !ctx.hasComponent) return { isEntryPoint: false, role: "hook" };
  if (ctx.hasComponent) return { isEntryPoint: false, role: "component" };
  if (ctx.onlyTypes || /(?:Types|Contracts|Dtos?)$/i.test(base)) return { isEntryPoint: false, role: "type_definition" };
  if (/(^|\/)(services|controllers|mvc|domain|features|modules|repositories|models|usecases)\/|(?:Service|Controller|Presenter|Repository|Model|UseCase|Monolith)$/i.test(ctx.file.path.replace(/\.[^.]+$/, ""))) {
    return { isEntryPoint: false, role: "service" };
  }
  if (/(^|\/)(utils|helpers|common|shared|constants)\/|(?:Helper|Helpers|Util|Utils)$/i.test(ctx.file.path.replace(/\.[^.]+$/, ""))) {
    return { isEntryPoint: false, role: "util" };
  }
  if (/(^|\/)lib\//i.test(ctx.file.path)) return { isEntryPoint: false, role: "service" };
  return { isEntryPoint: false, role: "other" };
}

function parseImportDecl(node: ts.ImportDeclaration, sf: ts.SourceFile): RawImportItem | null {
  if (!ts.isStringLiteral(node.moduleSpecifier)) return null;
  const clause = node.importClause;
  const bindings: string[] = [];
  let isNamespace = false;
  if (clause?.name) bindings.push(clause.name.text);
  if (clause?.namedBindings) {
    if (ts.isNamespaceImport(clause.namedBindings)) {
      bindings.push(clause.namedBindings.name.text);
      isNamespace = true;
    } else {
      for (const el of clause.namedBindings.elements) bindings.push(el.name.text);
    }
  }
  const named = clause?.namedBindings && ts.isNamedImports(clause.namedBindings) ? clause.namedBindings : null;
  const syntaxTypeOnly = Boolean(clause?.isTypeOnly) || Boolean(named && named.elements.length > 0 && named.elements.every((e) => e.isTypeOnly));
  return {
    specifier: node.moduleSpecifier.text,
    line: getLine(sf, node.getStart(sf)),
    kind: "static",
    syntaxTypeOnly,
    bindings,
    isSideEffect: !clause,
    isNamespaceOrStar: isNamespace,
  };
}

function parseDynamicOrRequire(node: ts.CallExpression, sf: ts.SourceFile): RawImportItem | null {
  const arg = node.arguments[0];
  if (!arg || !ts.isStringLiteral(arg)) return null;
  if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    return { specifier: arg.text, line: getLine(sf, node.getStart(sf)), kind: "dynamic", syntaxTypeOnly: false, bindings: [], isSideEffect: false, isNamespaceOrStar: false };
  }
  if (ts.isIdentifier(node.expression) && node.expression.text === "require") {
    return { specifier: arg.text, line: getLine(sf, node.getStart(sf)), kind: "require", syntaxTypeOnly: false, bindings: [], isSideEffect: false, isNamespaceOrStar: false };
  }
  return null;
}

function collectImportsAndUnused(sf: ts.SourceFile) {
  const imports: RawImportItem[] = [];
  const bindingRefs = new Map<string, number>();
  const importedBindings: Array<{ readonly name: string; readonly line: number }> = [];
  let exportCount = 0;
  let reexportCount = 0;

  function visit(node: ts.Node): void {
    if (ts.isImportDeclaration(node)) {
      const item = parseImportDecl(node, sf);
      if (item) {
        imports.push(item);
        for (const b of item.bindings) importedBindings.push({ name: b, line: item.line });
      }
      return;
    }
    if (ts.isExportDeclaration(node)) {
      exportCount += 1;
      if (node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        reexportCount += 1;
        imports.push({ specifier: node.moduleSpecifier.text, line: getLine(sf, node.getStart(sf)), kind: "reexport", syntaxTypeOnly: node.isTypeOnly, bindings: [], isSideEffect: false, isNamespaceOrStar: !node.exportClause });
      }
      return;
    }
    if (ts.isCallExpression(node)) {
      const dyn = parseDynamicOrRequire(node, sf);
      if (dyn) imports.push(dyn);
    }
    if (ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) exportCount += 1;
    if (ts.isIdentifier(node)) bindingRefs.set(node.text, (bindingRefs.get(node.text) ?? 0) + 1);
    ts.forEachChild(node, visit);
  }

  ts.forEachChild(sf, visit);
  const unusedImportLines = importedBindings.filter((b) => b.name !== "React" && (bindingRefs.get(b.name) ?? 0) === 0);
  return { imports, exportCount, reexportCount, unusedImportLines };
}

export function parseSourceBundle(file: DiscoveredFile): ParsedFileBundle {
  const sourceText = fs.readFileSync(file.absPath, "utf8");
  const contentHash = crypto.createHash("sha256").update(sourceText).digest("hex");
  const scriptKind = file.ext === ".ts" ? ts.ScriptKind.TS : file.ext === ".tsx" ? ts.ScriptKind.TSX : ts.ScriptKind.JSX;
  const sourceFile = ts.createSourceFile(file.path, sourceText, ts.ScriptTarget.Latest, true, scriptKind);

  const diags = (sourceFile as ts.SourceFile & { parseDiagnostics?: readonly ts.Diagnostic[] }).parseDiagnostics ?? [];
  const errBytes = diags.reduce((sum, d) => sum + Math.max(1, d.length ?? 1), 0);
  const parseStatus: ParseFileStatus =
    sourceText.length > 0 && errBytes / sourceText.length > 0.2 ? "skipped" : diags.length > 0 ? "partial" : "ok";

  const directive = detectDirective(sourceFile);
  const { imports, exportCount, reexportCount, unusedImportLines } = collectImportsAndUnused(sourceFile);
  const base = path.posix.basename(file.path, file.ext);
  const isBarrel = base === "index" && reexportCount >= 1 && sourceFile.statements.length > 0 && reexportCount / sourceFile.statements.length >= 0.5;
  const hasComponent = /<[A-Z][A-Za-z0-9]*|<[a-z]+\b[^>]*>|<>/.test(sourceText) && (file.ext === ".tsx" || file.ext === ".jsx");
  const hasHook = /export\s+(?:async\s+)?(?:function|const)\s+use[A-Z]/.test(sourceText);
  const onlyTypes = sourceFile.statements.length > 0 && sourceFile.statements.every((s) => ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s) || ts.isEnumDeclaration(s) || ts.isImportDeclaration(s));
  const { isEntryPoint, role } = detectEntryPointAndRole({ file, directive, hasComponent, hasHook, onlyTypes });

  return { file, sourceText, contentHash, sourceFile, parseStatus, directive, isBarrel, isEntryPoint, role, imports, exportCount, unusedImportLines };
}
