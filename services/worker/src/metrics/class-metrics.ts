import ts from "typescript";

interface MethodAccess {
  readonly name: string;
  readonly fields: ReadonlySet<string>;
  readonly calls: ReadonlySet<string>;
}

function collectFieldRefTypes(typeNode: ts.TypeNode | undefined): string[] {
  if (!typeNode) return [];
  const refs = new Set<string>();
  function walk(n: ts.Node): void {
    if (ts.isTypeReferenceNode(n) && ts.isIdentifier(n.typeName) && /^[A-Z]/.test(n.typeName.text)) {
      refs.add(n.typeName.text);
    }
    ts.forEachChild(n, walk);
  }
  walk(typeNode);
  return [...refs];
}

function collectClassMembers(cls: ts.ClassDeclaration) {
  const methods: ts.MethodDeclaration[] = [];
  const members: Array<Record<string, unknown>> = [];
  for (const m of cls.members) {
    const name = m.name && ts.isIdentifier(m.name) ? m.name.text : "<computed>";
    const mods = ts.canHaveModifiers(m) ? ts.getModifiers(m) ?? [] : [];
    const vis = mods.some((x) => x.kind === ts.SyntaxKind.PrivateKeyword) ? "private" : mods.some((x) => x.kind === ts.SyntaxKind.ProtectedKeyword) ? "protected" : "public";
    if (ts.isMethodDeclaration(m)) {
      methods.push(m);
      members.push({ name, kind: "method", visibility: vis, refTypes: collectFieldRefTypes(m.type) });
    } else if (ts.isPropertyDeclaration(m)) {
      members.push({ name, kind: "field", visibility: vis, refTypes: collectFieldRefTypes(m.type) });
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

export function computeClassLcom4(cls: ts.ClassDeclaration): {
  readonly lcom4: number;
  readonly members: ReadonlyArray<Record<string, unknown>>;
} {
  const { methods, members } = collectClassMembers(cls);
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
