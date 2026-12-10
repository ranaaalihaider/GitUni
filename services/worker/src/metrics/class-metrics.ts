import ts from "typescript";
import type { CodeSymbolRecord } from "@gituni/contracts";

interface MethodAccess {
  readonly name: string;
  readonly fields: ReadonlySet<string>;
  readonly calls: ReadonlySet<string>;
}

const BUILTIN_TYPE_NAMES = new Set([
  "Promise", "Array", "ReadonlyArray", "Record", "Partial", "Required", "Readonly",
  "Pick", "Omit", "Exclude", "Extract", "NonNullable", "ReturnType", "Map", "Set", "Date", "Error",
]);

export function compactTypeText(typeNode: ts.TypeNode | undefined, sf?: ts.SourceFile): string | null {
  if (!typeNode) return null;
  const raw = (sf ? typeNode.getText(sf) : typeNode.getText()).replace(/\s+/g, " ").trim();
  if (!raw) return null;
  return raw.length > 32 ? `${raw.slice(0, 31)}…` : raw;
}

export function collectAstRefTypes(root: ts.Node | undefined, sf?: ts.SourceFile): string[] {
  if (!root) return [];
  const refs = new Set<string>();
  function walk(n: ts.Node): void {
    if (ts.isTypeReferenceNode(n)) {
      const txt = (sf ? n.typeName.getText(sf) : ts.isIdentifier(n.typeName) ? n.typeName.text : "").split(".").pop()?.trim();
      if (txt && /^[A-Z]/.test(txt) && !BUILTIN_TYPE_NAMES.has(txt)) refs.add(txt);
    }
    ts.forEachChild(n, walk);
  }
  walk(root);
  return [...refs];
}

export function formatCallableParams(params: ts.NodeArray<ts.ParameterDeclaration>, sf?: ts.SourceFile): {
  readonly paramSig: string;
  readonly refTypes: readonly string[];
} {
  const parts: string[] = [];
  const refs = new Set<string>();
  for (const p of params.slice(0, 3)) {
    const pName = ts.isIdentifier(p.name) ? p.name.text : "arg";
    const pType = compactTypeText(p.type, sf);
    parts.push(pType ? `${pName}: ${pType.slice(0, 16)}` : pName);
    for (const r of collectAstRefTypes(p.type, sf)) refs.add(r);
  }
  if (params.length > 3) parts.push("…");
  return { paramSig: parts.join(", "), refTypes: [...refs] };
}

function collectClassMembers(cls: ts.ClassDeclaration, sf?: ts.SourceFile) {
  const methods: ts.MethodDeclaration[] = [];
  const members: Array<Record<string, unknown>> = [];
  for (const m of cls.members) {
    const mods = ts.canHaveModifiers(m) ? ts.getModifiers(m) ?? [] : [];
    const vis = mods.some((x) => x.kind === ts.SyntaxKind.PrivateKeyword) ? "private" : mods.some((x) => x.kind === ts.SyntaxKind.ProtectedKeyword) ? "protected" : "public";
    if (ts.isConstructorDeclaration(m)) {
      for (const p of m.parameters) {
        const pMods = ts.canHaveModifiers(p) ? ts.getModifiers(p) ?? [] : [];
        const hasPropMod = pMods.some((x) => x.kind === ts.SyntaxKind.PrivateKeyword || x.kind === ts.SyntaxKind.PublicKeyword || x.kind === ts.SyntaxKind.ProtectedKeyword || x.kind === ts.SyntaxKind.ReadonlyKeyword);
        if (hasPropMod && ts.isIdentifier(p.name)) {
          members.push({ name: p.name.text, kind: "field", visibility: "private", typeText: compactTypeText(p.type, sf), refTypes: collectAstRefTypes(p.type, sf) });
        }
      }
      continue;
    }
    const name = m.name && ts.isIdentifier(m.name) ? m.name.text : "<computed>";
    if (ts.isMethodDeclaration(m)) {
      methods.push(m);
      const { paramSig, refTypes: pRefs } = formatCallableParams(m.parameters, sf);
      const retType = compactTypeText(m.type, sf);
      const rRefs = collectAstRefTypes(m.type, sf);
      members.push({ name, kind: "method", visibility: vis, paramSig, typeText: retType, refTypes: [...new Set([...pRefs, ...rRefs])] });
    } else if (ts.isPropertyDeclaration(m)) {
      members.push({ name, kind: "field", visibility: vis, typeText: compactTypeText(m.type, sf), refTypes: collectAstRefTypes(m.type, sf) });
    }
  }
  return { methods, members };
}

function collectMethodAccesses(m: ts.MethodDeclaration): MethodAccess {
  const fields = new Set<string>();
  const calls = new Set<string>();
  function scan(n: ts.Node): void {
    if (ts.isPropertyAccessExpression(n) && n.expression.kind === ts.SyntaxKind.ThisKeyword) {
      if (ts.isCallExpression(n.parent) && n.parent.expression === n) calls.add(n.name.text);
      else fields.add(n.name.text);
    }
    ts.forEachChild(n, scan);
  }
  if (m.body) scan(m.body);
  return { name: m.name && ts.isIdentifier(m.name) ? m.name.text : "", fields, calls };
}

function areMethodsConnected(a: MethodAccess, b: MethodAccess): boolean {
  if (a.calls.has(b.name) || b.calls.has(a.name)) return true;
  return [...a.fields].some((f) => b.fields.has(f));
}

export function computeClassLcom4(cls: ts.ClassDeclaration, sf?: ts.SourceFile): {
  readonly lcom4: number;
  readonly members: ReadonlyArray<Record<string, unknown>>;
} {
  const { methods, members } = collectClassMembers(cls, sf);
  if (methods.length <= 1) return { lcom4: methods.length, members };

  const accesses = methods.map(collectMethodAccesses);
  const visited = new Set<number>();
  let components = 0;

  for (let i = 0; i < methods.length; i += 1) {
    if (visited.has(i)) continue;
    components += 1;
    const stack = [i];
    visited.add(i);
    while (stack.length > 0) {
      const cur = stack.pop()!;
      for (let j = 0; j < methods.length; j += 1) {
        if (!visited.has(j) && areMethodsConnected(accesses[cur]!, accesses[j]!)) {
          visited.add(j);
          stack.push(j);
        }
      }
    }
  }
  return { lcom4: components, members };
}

export function isExportedAstNode(node: ts.Node): boolean {
  if (ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) return true;
  const p = node.parent;
  const stmt = ts.isVariableDeclaration(p) && p.parent && ts.isVariableDeclarationList(p.parent) ? p.parent.parent : null;
  return Boolean(stmt && ts.canHaveModifiers(stmt) && ts.getModifiers(stmt)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
}

function collectTypeElements(elems: ts.NodeArray<ts.TypeElement>, sf: ts.SourceFile): ReadonlyArray<Record<string, unknown>> {
  const members: Array<Record<string, unknown>> = [];
  for (const m of elems) {
    if (ts.isPropertySignature(m) && m.name && ts.isIdentifier(m.name)) {
      members.push({ name: m.name.text, kind: "field", visibility: "public", typeText: compactTypeText(m.type, sf), refTypes: collectAstRefTypes(m.type, sf) });
    } else if (ts.isMethodSignature(m) && m.name && ts.isIdentifier(m.name)) {
      const { paramSig, refTypes: pRefs } = formatCallableParams(m.parameters, sf);
      const rRefs = collectAstRefTypes(m.type, sf);
      members.push({ name: m.name.text, kind: "method", visibility: "public", paramSig, typeText: compactTypeText(m.type, sf), refTypes: [...new Set([...pRefs, ...rRefs])] });
    }
  }
  return members.slice(0, 24);
}

function unwrapExpression(expr: ts.Expression): ts.Expression {
  let cur = expr;
  while (ts.isAsExpression(cur) || ts.isSatisfiesExpression(cur) || ts.isParenthesizedExpression(cur)) {
    cur = cur.expression;
  }
  return cur;
}

function extractZodObjectMembers(schemaVarName: string, sf: ts.SourceFile): ReadonlyArray<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  function findDecl(n: ts.Node): void {
    if (out.length > 0) return;
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === schemaVarName && n.initializer) {
      let cur: ts.Expression = unwrapExpression(n.initializer);
      while (ts.isCallExpression(cur) && ts.isPropertyAccessExpression(cur.expression) && cur.arguments.length === 0) {
        cur = cur.expression.expression;
      }
      if (ts.isCallExpression(cur) && cur.arguments[0] && ts.isObjectLiteralExpression(cur.arguments[0])) {
        for (const p of cur.arguments[0].properties) {
          if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name)) {
            const chain = p.initializer.getText(sf);
            const zType = /z\.number/.test(chain) ? "number" : /z\.boolean/.test(chain) ? "boolean" : /z\.array/.test(chain) ? "array" : /z\.enum/.test(chain) ? "enum" : "string";
            out.push({ name: p.name.text, kind: "field", visibility: "public", typeText: /optional|nullable/.test(chain) ? `${zType}?` : zType, refTypes: [] });
          }
        }
      }
    }
    ts.forEachChild(n, findDecl);
  }
  ts.forEachChild(sf, findDecl);
  return out.slice(0, 24);
}

function collectTypeAliasMembers(node: ts.TypeAliasDeclaration, sf: ts.SourceFile): ReadonlyArray<Record<string, unknown>> {
  if (ts.isTypeLiteralNode(node.type)) return collectTypeElements(node.type.members, sf);
  if (ts.isTypeReferenceNode(node.type) && node.type.typeArguments?.[0] && ts.isTypeQueryNode(node.type.typeArguments[0])) {
    const qName = node.type.typeArguments[0].exprName.getText(sf).split(".").pop()?.trim();
    if (qName) {
      const zodMembers = extractZodObjectMembers(qName, sf);
      if (zodMembers.length > 0) return zodMembers;
    }
  }
  if (ts.isIntersectionTypeNode(node.type)) {
    const out: Array<Record<string, unknown>> = [];
    for (const part of node.type.types) if (ts.isTypeLiteralNode(part)) out.push(...collectTypeElements(part.members, sf));
    const topRefs = collectAstRefTypes(node.type, sf);
    if (out.length === 0 && topRefs.length > 0) return [{ name: "<alias>", kind: "alias_ref", visibility: "public", refTypes: topRefs }];
    return out.slice(0, 24);
  }
  const refs = collectAstRefTypes(node.type, sf);
  return refs.length > 0 ? [{ name: "<alias>", kind: "alias_ref", visibility: "public", refTypes: refs }] : [];
}

export function buildTypeSymbol(filePath: string, node: ts.InterfaceDeclaration | ts.TypeAliasDeclaration | ts.EnumDeclaration, sf: ts.SourceFile): CodeSymbolRecord {
  const start = sf.getLineAndCharacterOfPosition(node.getStart(sf));
  const end = sf.getLineAndCharacterOfPosition(node.getEnd());
  const ext = ts.isInterfaceDeclaration(node) ? node.heritageClauses?.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword) : undefined;
  const members = ts.isInterfaceDeclaration(node)
    ? collectTypeElements(node.members, sf)
    : ts.isTypeAliasDeclaration(node)
      ? collectTypeAliasMembers(node, sf)
      : node.members.slice(0, 16).map((em) => ({ name: em.name.getText(sf), kind: "field", visibility: "public", refTypes: [] }));
  return {
    path: filePath, kind: ts.isInterfaceDeclaration(node) ? "interface" : ts.isTypeAliasDeclaration(node) ? "type" : "enum",
    name: node.name.text, start_line: start.line + 1, end_line: end.line + 1, start_col: start.character,
    exported: isExportedAstNode(node), loc: end.line - start.line + 1, cc: 1, cognitive: 0, params: 0, statements: 0,
    max_nesting: 0, parent_symbol: null, extends_name: ext?.types[0]?.expression.getText(sf) ?? null, implements_names: [], members,
  };
}

function extractObjectLiteralMethods(objLit: ts.ObjectLiteralExpression, sf: ts.SourceFile): { readonly members: ReadonlyArray<Record<string, unknown>>; readonly methodCount: number } {
  const members: Array<Record<string, unknown>> = [];
  let methodCount = 0;
  for (const prop of objLit.properties) {
    if (ts.isMethodDeclaration(prop) && prop.name && ts.isIdentifier(prop.name)) {
      methodCount += 1;
      const { paramSig, refTypes: pRefs } = formatCallableParams(prop.parameters, sf);
      members.push({ name: prop.name.text, kind: "method", visibility: "public", paramSig, typeText: compactTypeText(prop.type, sf), refTypes: [...new Set([...pRefs, ...collectAstRefTypes(prop.type, sf)])] });
    } else if (ts.isPropertyAssignment(prop) && ts.isIdentifier(prop.name) && (ts.isArrowFunction(prop.initializer) || ts.isFunctionExpression(prop.initializer))) {
      methodCount += 1;
      const { paramSig, refTypes: pRefs } = formatCallableParams(prop.initializer.parameters, sf);
      members.push({ name: prop.name.text, kind: "method", visibility: "public", paramSig, typeText: compactTypeText(prop.initializer.type, sf), refTypes: [...new Set([...pRefs, ...collectAstRefTypes(prop.initializer.type, sf)])] });
    }
  }
  return { members: members.slice(0, 20), methodCount };
}

export function buildObjectModuleSymbol(filePath: string, decl: ts.VariableDeclaration, sf: ts.SourceFile): CodeSymbolRecord | null {
  if (!ts.isIdentifier(decl.name) || !decl.initializer || !isExportedAstNode(decl)) return null;
  const unwrapped = unwrapExpression(decl.initializer);
  if (!ts.isObjectLiteralExpression(unwrapped)) return null;
  const objName = decl.name.text;
  const { members, methodCount } = extractObjectLiteralMethods(unwrapped, sf);
  if (methodCount === 0 && !/(?:Service|Repository|Repo|Controller|Presenter|Store|Manager|Client|Adapter)$/i.test(objName)) return null;
  const start = sf.getLineAndCharacterOfPosition(decl.getStart(sf));
  const end = sf.getLineAndCharacterOfPosition(decl.getEnd());
  const kind = /(?:Repository|Repo|Dao|Dal)$/i.test(objName) ? "repository_object" : "service_object";
  return {
    path: filePath, kind, name: objName, start_line: start.line + 1, end_line: end.line + 1, start_col: start.character,
    exported: true, loc: end.line - start.line + 1, cc: Math.max(1, methodCount), cognitive: 0, params: 0, statements: 0,
    max_nesting: 0, parent_symbol: null, extends_name: null, implements_names: [], members,
  };
}

export function buildDefaultObjectModuleSymbol(filePath: string, node: ts.ExportAssignment, sf: ts.SourceFile): CodeSymbolRecord | null {
  const unwrapped = unwrapExpression(node.expression);
  if (!ts.isObjectLiteralExpression(unwrapped)) return null;
  const { members, methodCount } = extractObjectLiteralMethods(unwrapped, sf);
  if (methodCount < 2) return null;
  const objName = (filePath.split("/").pop() ?? "Module").replace(/\.[^.]+$/, "");
  const start = sf.getLineAndCharacterOfPosition(node.getStart(sf));
  const end = sf.getLineAndCharacterOfPosition(node.getEnd());
  const kind = /(?:Repository|Repo|Dao|Dal)$/i.test(objName) ? "repository_object" : "service_object";
  return {
    path: filePath, kind, name: objName, start_line: start.line + 1, end_line: end.line + 1, start_col: start.character,
    exported: true, loc: end.line - start.line + 1, cc: Math.max(1, methodCount), cognitive: 0, params: 0, statements: 0,
    max_nesting: 0, parent_symbol: null, extends_name: null, implements_names: [], members,
  };
}
