import type { CodeSymbolRecord, GraphEdgeRecord, GraphLayer, GraphNodeRecord } from "@gituni/contracts";

const VALIDATION_PKG_IDS = new Set(["pkg:zod", "pkg:yup", "pkg:valibot", "pkg:joi", "pkg:superstruct", "pkg:ajv"]);
const GENERIC_BASENAMES = new Set(["route.ts", "route.js", "page.tsx", "page.jsx", "layout.tsx", "layout.jsx", "loading.tsx", "error.tsx", "not-found.tsx", "template.tsx", "index.ts", "index.tsx", "index.js"]);
const HTTP_VERBS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);

export interface ArchitecturalSignals {
  readonly validationFiles: ReadonlySet<string>;
  readonly directDbFiles: ReadonlySet<string>;
  readonly routeVerbsByPath: ReadonlyMap<string, readonly string[]>;
}

export function collectArchitecturalSignals(
  nodes: readonly GraphNodeRecord[],
  edges: readonly GraphEdgeRecord[],
  symbols: readonly CodeSymbolRecord[] = []
): ArchitecturalSignals {
  const dbClientFiles = new Set(nodes.filter((n) => n.exports_db_client).map((n) => n.id));
  const validationFiles = new Set<string>();
  const directDbFiles = new Set<string>();
  for (const e of edges) {
    if (e.type === "external_use" && VALIDATION_PKG_IDS.has(e.target_id)) validationFiles.add(e.source_id);
    if (e.type === "db_access" || (!e.is_type_only && dbClientFiles.has(e.target_id))) directDbFiles.add(e.source_id);
  }
  const verbs = new Map<string, Set<string>>();
  for (const s of symbols) {
    if (s.exported && HTTP_VERBS.has(s.name)) {
      const set = verbs.get(s.path) ?? new Set<string>();
      set.add(s.name);
      verbs.set(s.path, set);
    }
  }
  const routeVerbsByPath = new Map<string, readonly string[]>();
  for (const [p, set] of verbs.entries()) routeVerbsByPath.set(p, [...set]);
  return { validationFiles, directDbFiles, routeVerbsByPath };
}

export function disambiguatedFileLabel(node: GraphNodeRecord): string {
  if (node.kind !== "file") return node.label;
  const base = node.path.split("/").pop() ?? node.label;
  if (!GENERIC_BASENAMES.has(base)) return base;
  const trimmed = node.path.replace(/^src\//, "");
  if (trimmed.startsWith("app/api/")) return trimmed.replace(/^app\//, "");
  if (trimmed.startsWith("app/")) return trimmed.replace(/^app\//, "") || base;
  const segs = trimmed.split("/");
  return segs.length >= 2 ? segs.slice(-2).join("/") : trimmed;
}

export function detectNodePatternTags(node: GraphNodeRecord, sig: ArchitecturalSignals): readonly string[] {
  if (node.kind !== "file") return [];
  const tags: string[] = [];
  const stem = node.path.replace(/\.[^.]+$/, "");
  if (/(?:^|\/)mvc\//i.test(stem) || /(?:Controller|ViewPresenter|Presenter)$/i.test(stem)) tags.push("MVC");
  else if (/(?:^|\/)(?:features|modules)\//i.test(stem)) tags.push("Feature");
  if (/Monolith/i.test(stem) || (node.loc >= 240 && sig.directDbFiles.has(node.id) && node.role !== "route_handler" && !/Repository$/i.test(stem))) {
    tags.push("Monolith");
  }
  if (/(?:Repository|Dao|Dal)$/i.test(stem) || /(?:^|\/)repositories\//i.test(stem)) tags.push("Repo");
  if (sig.validationFiles.has(node.id)) tags.push("Zod");
  if ((node.role === "route_handler" || node.role === "page") && sig.directDbFiles.has(node.id)) tags.push("Direct-DB");
  return tags;
}

export function smartSubsystemBucket(node: GraphNodeRecord): string {
  const clean = node.path.replace(/^src\//, "");
  const segs = clean.split("/").filter(Boolean);
  if (segs.length <= 1) return node.path.replace(/\.[^.]+$/, "");
  if ((segs[0] === "features" || segs[0] === "modules" || segs[0] === "mvc") && segs[1]) {
    return `${segs[0]}/${segs[1]}`;
  }
  if (segs[0] === "app" && segs[1] === "api") {
    return segs[2] && segs.length > 3 ? `api/${segs[2]}` : "app/api";
  }
  if (segs[0] === "app") return "app/pages";
  return segs[0]!;
}

export function dominantLayerOf(members: readonly GraphNodeRecord[]): GraphLayer {
  const counts = new Map<GraphLayer, number>();
  for (const m of members) {
    if (m.layer !== "unknown") counts.set(m.layer, (counts.get(m.layer) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? members[0]?.layer ?? "unknown";
}
