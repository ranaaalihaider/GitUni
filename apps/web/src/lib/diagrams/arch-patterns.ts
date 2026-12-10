import type { CodeSymbolRecord, GraphEdgeRecord, GraphLayer, GraphNodeRecord } from "@gituni/contracts";

const VALIDATION_PKG_LABELS: Readonly<Record<string, string>> = {
  "pkg:zod": "Zod",
  "pkg:yup": "Yup",
  "pkg:valibot": "Valibot",
  "pkg:joi": "Joi",
  "pkg:superstruct": "Superstruct",
  "pkg:ajv": "Ajv",
};
const GENERIC_BASENAMES = new Set(["route.ts", "route.js", "page.tsx", "page.jsx", "layout.tsx", "layout.jsx", "loading.tsx", "error.tsx", "not-found.tsx", "template.tsx", "index.ts", "index.tsx", "index.js"]);
const HTTP_VERBS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);

export interface ArchitecturalSignals {
  readonly validationLibByFile: ReadonlyMap<string, string>;
  readonly directDbFiles: ReadonlySet<string>;
  readonly routeVerbsByPath: ReadonlyMap<string, readonly string[]>;
  readonly dbStackLabel: string;
}

export function detectRepoDbLabel(nodes: readonly GraphNodeRecord[]): string {
  const orms = new Set<string>();
  for (const n of nodes) {
    if (n.kind === "db_model") {
      const m = /^db:([^:]+):/i.exec(n.id);
      if (m?.[1] && m[1] !== "db") orms.add(m[1].toLowerCase());
    } else if (n.kind === "external_package") {
      if (n.label.includes("prisma")) orms.add("prisma");
      else if (n.label.includes("drizzle")) orms.add("drizzle");
      else if (n.label.includes("supabase")) orms.add("supabase");
      else if (n.label.includes("mongoose")) orms.add("mongoose");
      else if (n.label.includes("typeorm")) orms.add("typeorm");
      else if (n.label.includes("sequelize")) orms.add("sequelize");
    }
  }
  const names: Record<string, string> = { prisma: "Prisma", drizzle: "Drizzle", supabase: "Supabase", mongoose: "Mongoose", typeorm: "TypeORM", sequelize: "Sequelize", sql: "SQL" };
  const pretty = [...orms].map((o) => names[o] ?? o.toUpperCase()).slice(0, 2);
  return pretty.length > 0 ? pretty.join(" / ") : "Database / ORM";
}

export function collectArchitecturalSignals(
  nodes: readonly GraphNodeRecord[],
  edges: readonly GraphEdgeRecord[],
  symbols: readonly CodeSymbolRecord[] = []
): ArchitecturalSignals {
  const dbClientFiles = new Set(nodes.filter((n) => n.exports_db_client).map((n) => n.id));
  const validationLibByFile = new Map<string, string>();
  const directDbFiles = new Set<string>();
  for (const e of edges) {
    const valLabel = e.type === "external_use" ? VALIDATION_PKG_LABELS[e.target_id] : undefined;
    if (valLabel && !validationLibByFile.has(e.source_id)) validationLibByFile.set(e.source_id, valLabel);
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
  return { validationLibByFile, directDbFiles, routeVerbsByPath, dbStackLabel: detectRepoDbLabel(nodes) };
}

export function disambiguatedFileLabel(node: GraphNodeRecord): string {
  if (node.kind !== "file") return node.label;
  const base = node.path.split("/").pop() ?? node.label;
  if (!GENERIC_BASENAMES.has(base)) return base;
  const trimmed = node.path.replace(/^(?:apps|packages|services)\/[^/]+\//, "").replace(/^src\//, "");
  if (trimmed.startsWith("app/api/")) return trimmed.replace(/^app\//, "");
  if (trimmed.startsWith("pages/api/")) return trimmed.replace(/^pages\//, "");
  if (trimmed.startsWith("app/")) return trimmed.replace(/^app\//, "") || base;
  const segs = trimmed.split("/");
  return segs.length >= 2 ? segs.slice(-2).join("/") : trimmed;
}

function inferStyleTag(stem: string): string | null {
  if (/(?:^|\/)(?:mvc|controllers|presenters)\//i.test(stem) || /(?:Controller|ViewPresenter|Presenter)$/i.test(stem)) return "MVC";
  if (/(?:^|\/)(?:features|modules|domains)\//i.test(stem)) return "Feature";
  if (/(?:^|\/)(?:usecases|ports|adapters|application)\//i.test(stem)) return "Clean";
  return null;
}

export function detectNodePatternTags(node: GraphNodeRecord, sig: ArchitecturalSignals): readonly string[] {
  if (node.kind !== "file") return [];
  const tags: string[] = [];
  const stem = node.path.replace(/\.[^.]+$/, "");
  const styleTag = inferStyleTag(stem);
  if (styleTag) tags.push(styleTag);
  const isRepo = /(?:Repository|Dao|Dal)$/i.test(stem) || /(?:^|\/)(?:repositories|dal|dao)\//i.test(stem);
  if (isRepo) tags.push("Repo");
  const fanIn = Number(node.features_raw.fan_in ?? 0);
  const isMixedHub = node.role !== "route_handler" && !isRepo && sig.directDbFiles.has(node.id) && (node.loc >= 220 || (node.function_count >= 6 && fanIn >= 2));
  if (/Monolith/i.test(stem) || isMixedHub) tags.push("Monolith");
  if (node.role === "server_action") tags.push("Action");
  const valLib = sig.validationLibByFile.get(node.id);
  if (valLib) tags.push(valLib);
  if ((node.role === "route_handler" || node.role === "page") && sig.directDbFiles.has(node.id)) tags.push("Direct-DB");
  return tags;
}

export function smartSubsystemBucket(node: GraphNodeRecord): string {
  const wsMatch = /^((?:apps|packages|services)\/[^/]+)\/(?:src\/)?(.+)$/.exec(node.path);
  const wsPrefix = wsMatch ? `${wsMatch[1]}/` : "";
  const clean = (wsMatch ? wsMatch[2]! : node.path).replace(/^src\//, "");
  const segs = clean.split("/").filter(Boolean);
  if (segs.length <= 1) return `${wsPrefix}${clean.replace(/\.[^.]+$/, "")}`;
  if ((segs[0] === "features" || segs[0] === "modules" || segs[0] === "mvc" || segs[0] === "domains") && segs[1]) {
    return `${wsPrefix}${segs[0]}/${segs[1]}`;
  }
  if ((segs[0] === "app" || segs[0] === "pages") && segs[1] === "api") {
    return segs[2] && segs.length > 3 ? `${wsPrefix}api/${segs[2]}` : `${wsPrefix}${segs[0]}/api`;
  }
  if (segs[0] === "app" || segs[0] === "pages") return `${wsPrefix}${segs[0]}/routes`;
  return `${wsPrefix}${segs[0]!}`;
}

export function dominantLayerOf(members: readonly GraphNodeRecord[]): GraphLayer {
  const counts = new Map<GraphLayer, number>();
  for (const m of members) {
    if (m.layer !== "unknown") counts.set(m.layer, (counts.get(m.layer) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? members[0]?.layer ?? "unknown";
}
