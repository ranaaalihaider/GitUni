import type { FindingSeverity, GraphEdgeRecord, GraphNodeRecord } from "@gituni/contracts";
import type { DiagramSnapshotData } from "./types";
import { collectArchitecturalSignals, smartSubsystemBucket } from "./arch-patterns";

export const GITDIAGRAM_ENGINE_VERSION = "3.3.0";

export interface GitDiagramEdgeMeta {
  readonly id: string;
  readonly sourceMermaidId: string;
  readonly targetMermaidId: string;
  readonly sourceLabel: string;
  readonly targetLabel: string;
  readonly kind: string;
  readonly label: string;
  readonly isViolation: boolean;
  readonly estimated?: boolean;
  readonly violationType: string | null;
  readonly severity: FindingSeverity | null;
  readonly reason: string | null;
  readonly evidence: ReadonlyArray<{ readonly file: string; readonly line: number }>;
}

export interface GitDiagramResult {
  readonly mermaidCode: string;
  readonly explanation: string;
  readonly nodePaths: Readonly<Record<string, string>>;
  readonly edgeEvidence: readonly GitDiagramEdgeMeta[];
  readonly model: string;
  readonly cached?: boolean;
}

const CLASS_DEFS = [
  "  classDef actor fill:#EEF2FF,stroke:#6366F1,color:#312E81,stroke-width:2px",
  "  classDef frontend fill:#DBEAFE,stroke:#3B82F6,color:#1E3A8A,stroke-width:1.5px",
  "  classDef api fill:#FEF3C7,stroke:#F59E0B,color:#78350F,stroke-width:1.5px",
  "  classDef service fill:#DCFCE7,stroke:#22C55E,color:#14532D,stroke-width:1.5px",
  "  classDef data fill:#FFE4E6,stroke:#F43F5E,color:#881337,stroke-width:1.5px",
  "  classDef database fill:#FECDD3,stroke:#E11D48,color:#881337,stroke-width:2px",
];

function cleanLabel(raw: string, maxLen = 42): string {
  const s = raw.replace(/[\r\n\t]+/g, " ").replace(/["'`<>[\]{}()|;]/g, "").replace(/\s+/g, " ").trim();
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s || "Module";
}

function splitWords(name: string): string {
  return name
    .replace(/\.(tsx|ts|jsx|js|mjs|cjs)$/i, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ")
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function humanizeNodeTitle(f: GraphNodeRecord, verbs?: readonly string[]): string {
  const segs = f.path.split("/").filter(Boolean);
  const file = segs[segs.length - 1] ?? f.path;
  const parent = segs[segs.length - 2] ?? "";
  const grand = segs[segs.length - 3] ?? "";

  if (f.role === "layout") return parent && parent !== "app" ? `${splitWords(parent)} Layout` : "App Layout";
  if (f.role === "page") {
    if (!parent || parent === "app" || parent === "pages" || parent === "src") return "Home Dashboard";
    return `${splitWords(parent)} Page`;
  }
  if (f.role === "route_handler") {
    const res = parent.startsWith("[") && grand ? `${splitWords(grand)} ${parent}` : splitWords(parent || file);
    const vSuffix = verbs?.length ? ` (${verbs.slice(0, 3).join("/")})` : "";
    return `${res} API${vSuffix}`;
  }
  if (file.toLowerCase().startsWith("prisma")) return "Prisma Client";
  return splitWords(file);
}

function edgePriority(e: GraphEdgeRecord, roleById: ReadonlyMap<string, string>): number {
  if (e.type === "api_call" || e.type === "server_action_call") return 1;
  if (e.type === "renders") return 2;
  const srcRole = roleById.get(e.source_id) ?? "";
  if (e.type === "calls" && (srcRole === "page" || srcRole === "layout" || srcRole === "route_handler")) return 3;
  if (e.is_violation) return 4;
  if (e.type === "calls") return 5;
  return 6;
}

function edgeVerb(e: GraphEdgeRecord): string {
  if (e.type === "api_call" || e.type === "server_action_call") return "fetches";
  if (e.type === "renders") return "renders";
  if (e.type === "calls") return "calls";
  return "uses";
}

function appendCollapsedDbEdges(opts: {
  readonly edges: readonly GraphEdgeRecord[];
  readonly fileToId: ReadonlyMap<string, string>;
  readonly dbLabel: string;
  readonly lines: string[];
  readonly edgeEvidence: GitDiagramEdgeMeta[];
}): void {
  const { edges, fileToId, dbLabel, lines, edgeEvidence } = opts;
  const bySource = new Map<string, { models: Set<string>; violation: boolean; estimated: boolean; sev: FindingSeverity | null; reason: string | null; ev: Array<{ file: string; line: number }> }>();
  for (const e of edges) {
    if (e.type !== "db_access") continue;
    const model = e.target_id.split(":").pop() ?? e.target_id;
    const source = fileToId.get(e.source_id);
    if (!source) continue;
    const cur = bySource.get(source) ?? { models: new Set<string>(), violation: false, estimated: false, sev: null, reason: null, ev: [] };
    cur.models.add(model);
    if (e.is_violation && (!cur.violation || cur.estimated)) { cur.violation = true; cur.estimated = e.is_estimated; cur.sev = e.severity; cur.reason = e.violation_reason; }
    for (const item of e.evidence) if (cur.ev.length < 15) cur.ev.push({ file: item.file, line: item.line });
    bySource.set(source, cur);
  }
  for (const [srcId, info] of [...bySource.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const srcPath = info.ev[0]?.file ?? srcId;
    const models = [...info.models].sort();
    const label = models.length <= 3 ? `queries ${models.join(", ")}` : `queries ${models.length} models`;
    const arrow = info.violation ? "-.->" : "-->";
    const idx = edgeEvidence.length;
    lines.push(`  ${srcId} ${arrow}|"${cleanLabel(label, 34)}"| DB_MAIN`);
    if (info.violation) lines.push(`  linkStyle ${idx} stroke:${info.estimated ? "#B45309" : "#DC2626"},stroke-width:2.5px`);
    edgeEvidence.push({
      id: `gd_db_${idx}`, sourceMermaidId: srcId, targetMermaidId: "DB_MAIN",
      sourceLabel: srcPath, targetLabel: `${dbLabel} (${models.join(", ")})`,
      kind: "db_access", label, isViolation: info.violation, estimated: info.estimated,
      violationType: info.violation ? "DIRECT_DB_ACCESS" : null, severity: info.sev, reason: info.reason,
      evidence: info.ev.length > 0 ? info.ev : [{ file: srcPath, line: 1 }],
    });
  }
}

function appendCodeEdges(opts: {
  readonly edges: readonly GraphEdgeRecord[];
  readonly fileToId: ReadonlyMap<string, string>;
  readonly roleById: ReadonlyMap<string, string>;
  readonly lines: string[];
  readonly edgeEvidence: GitDiagramEdgeMeta[];
}): void {
  const { edges, fileToId, roleById, lines, edgeEvidence } = opts;
  const callPairs = new Set(
    edges
      .filter((e) => e.type === "calls" || e.type === "renders" || e.type === "api_call" || e.type === "server_action_call")
      .map((e) => `${e.source_id}|${e.target_id}`),
  );
  const sorted = edges
    .filter((e) => !e.meta.factual_barrel_hop && !e.is_type_only && e.type !== "external_use" && e.type !== "route_wraps" && e.type !== "db_access")
    .filter((e) => !(e.type === "imports_runtime" && !e.is_violation && callPairs.has(`${e.source_id}|${e.target_id}`)))
    .sort((a, b) => Number(b.is_violation) - Number(a.is_violation) || Number(a.is_estimated) - Number(b.is_estimated) || edgePriority(a, roleById) - edgePriority(b, roleById) || a.source_id.localeCompare(b.source_id));

  const seen = new Set<string>();
  for (const e of sorted) {
    const s = fileToId.get(e.source_id);
    const t = fileToId.get(e.target_id);
    if (!s || !t || s === t) continue;
    const key = `${s}|${t}`;
    if (seen.has(key) || edgeEvidence.length >= 180) continue;
    seen.add(key);
    const idx = edgeEvidence.length;
    const verb = edgeVerb(e);
    const arrow = e.is_violation ? "-.->" : "-->";
    lines.push(`  ${s} ${arrow}|"${verb}${e.is_violation && e.is_estimated ? " (review)" : ""}"| ${t}`);
    if (e.is_violation) lines.push(`  linkStyle ${idx} stroke:${e.is_estimated ? "#B45309" : "#DC2626"},stroke-width:2.5px`);
    const ev = e.evidence.slice(0, 12).map((item) => ({ file: item.file, line: item.line }));
    edgeEvidence.push({
      id: e.id, sourceMermaidId: s, targetMermaidId: t,
      sourceLabel: e.source_id, targetLabel: e.target_id,
      kind: e.type, label: verb, isViolation: e.is_violation, estimated: e.is_estimated,
      violationType: e.violation_type, severity: e.severity, reason: e.violation_reason,
      evidence: ev.length > 0 ? ev : [{ file: e.source_id, line: 1 }],
    });
  }
}

function partitionTiers(files: readonly GraphNodeRecord[]) {
  const ui: GraphNodeRecord[] = [];
  const api: GraphNodeRecord[] = [];
  const domain: GraphNodeRecord[] = [];
  const data: GraphNodeRecord[] = [];
  for (const f of files) {
    if (f.role === "layout" || f.role === "page" || f.layer === "presentation" || f.layer === "state") ui.push(f);
    else if (f.role === "route_handler" || f.layer === "api") api.push(f);
    else if (f.layer === "data" || f.layer === "shared") data.push(f);
    else domain.push(f);
  }
  const uiRank = (n: GraphNodeRecord) => (n.role === "layout" ? 0 : n.role === "page" ? 1 : 2);
  ui.sort((a, b) => uiRank(a) - uiRank(b) || a.path.localeCompare(b.path));
  api.sort((a, b) => a.path.localeCompare(b.path));
  domain.sort((a, b) => a.path.localeCompare(b.path));
  data.sort((a, b) => a.path.localeCompare(b.path));
  return { ui, api, domain, data };
}

function overviewKey(file: GraphNodeRecord, compact: boolean) {
  const bucket = smartSubsystemBucket(file);
  if (!compact) return bucket;
  // At system scale group related features and routes, but retain workspace boundaries.
  const match = /^((?:(?:apps|packages|services)\/[^/]+\/)?(?:api|features|modules|domains))\//.exec(bucket);
  if (match) return match[1]!;
  if (file.layer === "shared" || file.layer === "data") return bucket + " / " + file.layer;
  return bucket;
}

function emitTierSubgraph(ctx: {
  readonly compact: boolean;
  readonly lines: string[];
  readonly fileToId: Map<string, string>;
  readonly nodePaths: Record<string, string>;
  readonly routeVerbs: ReadonlyMap<string, readonly string[]>;
  readonly counter: { n: number };
}, spec: { readonly id: string; readonly title: string; readonly items: readonly GraphNodeRecord[]; readonly cls: string; readonly dbLabel?: string }): void {
  if (spec.items.length === 0 && !spec.dbLabel) return;
  ctx.lines.push(`  subgraph ${spec.id}["${spec.title}"]`);
  // Summarize large tiers without dropping unselected files and their edges.
  const grouped = ctx.compact || spec.items.length > 22;
  const groups = new Map<string, GraphNodeRecord[]>();
  for (const file of spec.items) {
    const key = grouped ? overviewKey(file, ctx.compact) : file.id;
    const members = groups.get(key) ?? [];
    members.push(file);
    groups.set(key, members);
  }
  for (const [key, members] of groups) {
    const f = members[0]!;
    const nid = `N${ctx.counter.n++}`;
    for (const file of members) ctx.fileToId.set(file.id, nid);
    if (members.length > 1) {
      ctx.lines.push(`    ${nid}["${cleanLabel(key, 48)}<br/>${members.length} files"]:::${spec.cls}`);
      continue;
    }
    ctx.nodePaths[nid] = f.path;
    const label = cleanLabel(humanizeNodeTitle(f, ctx.routeVerbs.get(f.id)), 36);
    const shortPath = f.path.split("/").slice(-2).join("/");
    ctx.lines.push(`    ${nid}["${label}<br/>[${shortPath}]"]:::${spec.cls}`);
  }
  if (spec.dbLabel) ctx.lines.push(`    DB_MAIN[("${cleanLabel(spec.dbLabel, 24)} Database")]:::database`);
  ctx.lines.push("  end");
}

export async function generateGitDiagramSystemArchitecture(data: DiagramSnapshotData): Promise<GitDiagramResult> {
  const sig = collectArchitecturalSignals(data.nodes, data.edges, data.symbols);
  const files = data.nodes.filter((n) => n.kind === "file" && !n.is_test && !n.is_config);
  const tiers = partitionTiers(files);
  const roleById = new Map(files.map((f) => [f.id, f.role]));
  const fileToId = new Map<string, string>();
  const nodePaths: Record<string, string> = {};
  const edgeEvidence: GitDiagramEdgeMeta[] = [];
  const lines: string[] = ["flowchart TD"];
  const ctx = { compact: files.length > 100, lines, fileToId, nodePaths, routeVerbs: sig.routeVerbsByPath, counter: { n: 0 } };

  const hasDb = data.nodes.some((n) => n.kind === "db_model") || data.schemaEntities.length > 0;
  const entryPages = tiers.ui.filter((f) => f.role === "page");
  if (entryPages.length > 0) lines.push(`  ACTOR(("User / Client")):::actor`);

  emitTierSubgraph(ctx, { id: "SG_UI", title: "User Interface", items: tiers.ui, cls: "frontend" });
  emitTierSubgraph(ctx, { id: "SG_API", title: "API Routes", items: tiers.api, cls: "api" });
  emitTierSubgraph(ctx, { id: "SG_DOM", title: "Domain Modules", items: tiers.domain, cls: "service" });
  emitTierSubgraph(ctx, { id: "SG_DATA", title: "Data and Shared", items: tiers.data, cls: "data", dbLabel: hasDb ? sig.dbStackLabel : undefined });

  const linked = new Set<string>();
  for (const p of entryPages) {
    const pid = fileToId.get(p.id);
    if (!pid || linked.has(pid)) continue;
    linked.add(pid);
    lines.push(`  ACTOR -->|"uses"| ${pid}`);
    edgeEvidence.push({
      id: `gd_entry_${edgeEvidence.length}`, sourceMermaidId: "ACTOR", targetMermaidId: pid,
      sourceLabel: "User / Client", targetLabel: p.path, kind: "entrypoint", label: "uses",
      isViolation: false, violationType: null, severity: null, reason: null, evidence: [{ file: p.path, line: 1 }],
    });
  }
  appendCodeEdges({ edges: data.edges, fileToId, roleById, lines, edgeEvidence });
  if (hasDb) appendCollapsedDbEdges({ edges: data.edges, fileToId, dbLabel: sig.dbStackLabel, lines, edgeEvidence });
  lines.push(...CLASS_DEFS);

  return {
    mermaidCode: lines.join("\n"),
    explanation: `Static overview of ${data.repository.full_name} (${tiers.ui.length} UI, ${tiers.api.length} API routes, ${tiers.domain.length} domain modules, ${tiers.data.length} data/shared files${hasDb ? `, ${sig.dbStackLabel} persistence` : ""}). Large tiers group files by subsystem. Shows representative connections between groups, with up to 180 entry and code links.`,
    nodePaths,
    edgeEvidence,
    model: "static-ast-engine",
  };
}
