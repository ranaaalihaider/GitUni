import ts from "typescript";
import type { ParsedFileBundle } from "../parse/extract-file.ts";

export interface SemanticImportInfo {
  readonly exportedValueSymbolsByFile: ReadonlyMap<string, ReadonlySet<string>>;
  readonly exportedTypeSymbolsByFile: ReadonlyMap<string, ReadonlySet<string>>;
}

interface FileExportAcc {
  readonly localValues: Set<string>;
  readonly localTypes: Set<string>;
  readonly values: Set<string>;
  readonly types: Set<string>;
}

function hasExportModifier(node: ts.Node): boolean {
  const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return Boolean(mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
}

function hasDefaultModifier(node: ts.Node): boolean {
  const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return Boolean(mods?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword));
}

function collectBindingNames(name: ts.BindingName, out: Set<string>): void {
  if (ts.isIdentifier(name)) { out.add(name.text); return; }
  for (const el of name.elements) {
    if (ts.isBindingElement(el)) collectBindingNames(el.name, out);
  }
}

function indexStatement(stmt: ts.Statement, acc: FileExportAcc): void {
  const exported = hasExportModifier(stmt);
  if (ts.isInterfaceDeclaration(stmt) || ts.isTypeAliasDeclaration(stmt)) {
    acc.localTypes.add(stmt.name.text);
    if (exported) acc.types.add(stmt.name.text);
    return;
  }
  if (ts.isFunctionDeclaration(stmt) || ts.isClassDeclaration(stmt) || ts.isEnumDeclaration(stmt)) {
    const n = stmt.name?.text;
    if (n) { acc.localValues.add(n); if (exported) acc.values.add(n); }
    if (exported && hasDefaultModifier(stmt)) acc.values.add("default");
    return;
  }
  if (ts.isVariableStatement(stmt)) {
    const names = new Set<string>();
    for (const decl of stmt.declarationList.declarations) collectBindingNames(decl.name, names);
    for (const n of names) { acc.localValues.add(n); if (exported) acc.values.add(n); }
    return;
  }
  if (ts.isExportAssignment(stmt)) acc.values.add("default");
}

function applyExportDeclarations(sf: ts.SourceFile, acc: FileExportAcc): void {
  for (const stmt of sf.statements) {
    if (!ts.isExportDeclaration(stmt) || !stmt.exportClause || !ts.isNamedExports(stmt.exportClause)) continue;
    for (const el of stmt.exportClause.elements) {
      const exportedName = el.name.text;
      const localName = el.propertyName ? el.propertyName.text : exportedName;
      if (stmt.isTypeOnly || el.isTypeOnly) acc.types.add(exportedName);
      else if (!stmt.moduleSpecifier && acc.localTypes.has(localName) && !acc.localValues.has(localName)) acc.types.add(exportedName);
      else acc.values.add(exportedName);
    }
  }
}

/**
 * Linear-time AST semantic export index (P1-M3-F10) without npm install or code execution.
 * Identifies which exported symbols in each file are type-only vs runtime values so
 * imports without an explicit `type` modifier are classified accurately (P1-M3-F14) in O(N).
 */
export function buildSemanticExportIndex(bundles: readonly ParsedFileBundle[]): SemanticImportInfo {
  const valueMap = new Map<string, Set<string>>();
  const typeMap = new Map<string, Set<string>>();

  for (const bundle of bundles) {
    if (bundle.parseStatus === "skipped") continue;
    const acc: FileExportAcc = {
      localValues: new Set(),
      localTypes: new Set(),
      values: new Set(),
      types: new Set(),
    };
    for (const stmt of bundle.sourceFile.statements) indexStatement(stmt, acc);
    applyExportDeclarations(bundle.sourceFile, acc);
    valueMap.set(bundle.file.path, acc.values);
    typeMap.set(bundle.file.path, acc.types);
  }

  return {
    exportedValueSymbolsByFile: valueMap,
    exportedTypeSymbolsByFile: typeMap,
  };
}

export function isInferredTypeOnlyImport(
  bindings: readonly string[],
  targetPath: string,
  semantic: SemanticImportInfo
): boolean {
  if (bindings.length === 0) return false;
  const targetValues = semantic.exportedValueSymbolsByFile.get(targetPath);
  const targetTypes = semantic.exportedTypeSymbolsByFile.get(targetPath);
  if (!targetValues || !targetTypes) return false;
  return bindings.every((b) => targetTypes.has(b) && !targetValues.has(b));
}
