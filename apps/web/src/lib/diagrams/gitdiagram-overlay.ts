import type { GraphEdgeRecord, GraphNodeRecord } from "@gituni/contracts";
import type { DiagramSnapshotData } from "./types";
import type { GitDiagramEdgeMeta, GitDiagramResult } from "./gitdiagram-engine";
import { collectArchitecturalSignals } from "./arch-patterns";

type DiffStatus = "added" | "removed" | "modified" | "unchanged";

interface DiffNodeItem {
  readonly node: GraphNodeRecord;
  readonly status: DiffStatus;
}

const OVERLAY_CLASS_DEFS = [
  "  classDef diffAdded fill:#DCFCE7,stroke:#16A34A,color:#14532D,stroke-width:2.5px",
  "  classDef diffRemoved fill:#FEE2E2,stroke:#DC2626,color:#7F1D1D,stroke-width:2.5px,stroke-dasharray:5 3",
  "  classDef diffModified fill:#FEF3C7,stroke:#D97706,color:#78350F,stroke-width:2px",
  "  classDef diffUnchanged fill:#F8FAFC,stroke:#CBD5E1,color:#64748B,stroke-width:1px",
  "  classDef database fill:#F1F5F9,stroke:#64748B,color:#334155,stroke-width:1.5px",
];

function cleanText(raw: string, maxLen = 36): string {
  const s = raw.replace(/[\r\n\t]+/g, " ").replace(/["'`<>[\]{}()|;]/g, "").replace(/\s+/g, " ").trim();
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s || "Module";
}

function tierOf(f: GraphNodeRecord): "ui" | "api" | "domain" | "data" {
  if (f.role === "layout" || f.role === "page" || f.layer === "presentation" || f.layer === "state") return "ui";
  if (f.role === "route_handler" || f.layer === "api") return "api";
  if (f.layer === "data" || f.layer === "shared") return "data";
  return "domain";
}

function diffClassFor(status: DiffStatus): string {
  if (status === "added") return "diffAdded";
  if (status === "removed") return "diffRemoved";
  if (status === "modified") return "diffModified";
  return "diffUnchanged";
}

function diffPrefixFor(status: DiffStatus): string {
  if (status === "added") return "+ ";
  if (status === "removed") return "− ";
  if (status === "modified") return "~ ";
  return "";
}

function collectDiffFiles(baseData: DiagramSnapshotData, headData: DiagramSnapshotData) {
  const isSrc = (n: GraphNodeRecord) => n.kind === "file" && !n.is_test && !n.is_config;
  const baseMap = new Map(baseData.nodes.filter(isSrc).map((n) => [n.path, n]));
  const headMap = new Map(headData.nodes.filter(isSrc).map((n) => [n.path, n]));
  const items: DiffNodeItem[] = [];
  let added = 0;
  let removed = 0;
  let modified = 0;

  for (const [p, hn] of headMap) {
    const bn = baseMap.get(p);
    if (!bn) { added += 1; items.push({ node: hn, status: "added" }); }
    else if (bn.loc !== hn.loc || bn.layer !== hn.layer || bn.role !== hn.role || bn.function_count !== hn.function_count) {
      modified += 1; items.push({ node: hn, status: "modified" });
    } else {
      items.push({ node: hn, status: "unchanged" });
    }
  }
  for (const [p, bn] of baseMap) {
    if (!headMap.has(p)) { removed += 1; items.push({ node: bn, status: "removed" }); }
  }
  return { items, added, removed, modified };
}

function edgeKey(e: GraphEdgeRecord): string {
  const tgt = e.type === "db_access" ? "DB_MAIN" : e.target_id;
  return `${e.source_id}|${tgt}|${e.type}`;
}

function mergeDiffEdges(baseEdges: readonly GraphEdgeRecord[], headEdges: readonly GraphEdgeRecord[]) {
  const keep = (e: GraphEdgeRecord) => !e.meta.factual_barrel_hop && !e.is_type_only && e.type !== "external_use" && e.type !== "route_wraps";
  const bMap = new Map(baseEdges.filter(keep).map((e) => [edgeKey(e), e]));
  const hMap = new Map(headEdges.filter(keep).map((e) => [edgeKey(e), e]));
  const merged: Array<{ readonly e: GraphEdgeRecord; readonly status: DiffStatus }> = [];
  let added = 0;
  let removed = 0;
  for (const [k, he] of hMap) {
    if (!bMap.has(k)) { added += 1; merged.push({ e: he, status: "added" }); }
    else merged.push({ e: he, status: "unchanged" });
  }
  for (const [k, be] of bMap) if (!hMap.has(k)) { removed += 1; merged.push({ e: be, status: "removed" }); }
  const rank = (s: DiffStatus) => (s === "added" ? 0 : s === "removed" ? 1 : 2);
  merged.sort((a, b) => rank(a.status) - rank(b.status));
  return { merged, added, removed };
}

function diffEdgeLinkCss(status: DiffStatus): string {
  if (status === "added") return "stroke:#16A34A,stroke-width:3px";
  if (status === "removed") return "stroke:#DC2626,stroke-width:3px,stroke-dasharray:6 4";
  return "stroke:#94A3B8,stroke-width:1.1px";
}

function emitDiffEdges(opts: {
  readonly baseEdges: readonly GraphEdgeRecord[];
  readonly headEdges: readonly GraphEdgeRecord[];
  readonly fileToId: ReadonlyMap<string, string>;
  readonly hasDb: boolean;
  readonly lines: string[];
  readonly edgeEvidence: GitDiagramEdgeMeta[];
}): { readonly added: number; readonly removed: number } {
  const { fileToId, hasDb, lines, edgeEvidence } = opts;
  const { merged, added, removed } = mergeDiffEdges(opts.baseEdges, opts.headEdges);
  const seen = new Set<string>();
  for (const { e, status } of merged) {
    const s = fileToId.get(e.source_id);
    const t = e.type === "db_access" ? (hasDb ? "DB_MAIN" : undefined) : fileToId.get(e.target_id);
    if (!s || !t || s === t) continue;
    const dedup = `${s}|${t}|${status}`;
    if (seen.has(dedup) || edgeEvidence.length >= 180) continue;
    seen.add(dedup);
    const idx = edgeEvidence.length;
    const verb = e.type === "api_call" ? "fetches" : e.type === "db_access" ? "queries" : e.type === "imports_runtime" ? "uses" : e.type;
    const label = `${diffPrefixFor(status)}${verb}`;
    lines.push(`  ${s} ${status === "removed" ? "-.->" : "-->"}|"${cleanText(label, 24)}"| ${t}`);
    lines.push(`  linkStyle ${idx} ${diffEdgeLinkCss(status)}`);
    const ev = e.evidence.slice(0, 10).map((item) => ({ file: item.file, line: item.line }));
    edgeEvidence.push({
      id: `gd_diff_${idx}`, sourceMermaidId: s, targetMermaidId: t,
      sourceLabel: e.source_id, targetLabel: e.type === "db_access" ? "Database" : e.target_id,
      kind: e.type, label, isViolation: status === "removed" || e.is_violation,
      violationType: status === "added" ? "ADDED_IN_HEAD" : status === "removed" ? "REMOVED_FROM_BASE" : e.violation_type,
      severity: e.severity, reason: e.violation_reason,
      evidence: ev.length > 0 ? ev : [{ file: e.source_id, line: 1 }],
    });
  }
  return { added, removed };
}

export function generateGitDiagramComparisonOverlay(baseData: DiagramSnapshotData, headData: DiagramSnapshotData): GitDiagramResult {
  const sig = collectArchitecturalSignals(headData.nodes, headData.edges, headData.symbols);
  const { items, added, removed, modified } = collectDiffFiles(baseData, headData);
  const hasDb = headData.schemaEntities.length > 0 || baseData.schemaEntities.length > 0;
  const buckets: Record<"ui" | "api" | "domain" | "data", DiffNodeItem[]> = { ui: [], api: [], domain: [], data: [] };
  for (const item of items) buckets[tierOf(item.node)].push(item);

  const lines: string[] = ["flowchart TD"];
  const fileToId = new Map<string, string>();
  const nodePaths: Record<string, string> = {};
  const edgeEvidence: GitDiagramEdgeMeta[] = [];
  let nIdx = 0;

  const tiers: Array<readonly [string, string, DiffNodeItem[], boolean]> = [
    ["SG_UI", "User Interface", buckets.ui, false],
    ["SG_API", "API Routes", buckets.api, false],
    ["SG_DOM", "Domain Modules", buckets.domain, false],
    ["SG_DATA", "Data and Shared", buckets.data, hasDb],
  ];
  for (const [sgId, title, list, addDb] of tiers) {
    if (list.length === 0 && !addDb) continue;
    list.sort((a, b) => a.node.path.localeCompare(b.node.path));
    lines.push(`  subgraph ${sgId}["${title}"]`);
    for (const { node, status } of list.slice(0, 26)) {
      const nid = `N${nIdx++}`;
      fileToId.set(node.id, nid);
      nodePaths[nid] = node.path;
      const shortPath = node.path.split("/").slice(-2).join("/");
      lines.push(`    ${nid}["${cleanText(`${diffPrefixFor(status)}${node.label}`, 30)}<br/>[${shortPath}]"]:::${diffClassFor(status)}`);
    }
    if (addDb) lines.push(`    DB_MAIN[("${cleanText(sig.dbStackLabel, 24)} Database")]:::database`);
    lines.push("  end");
  }

  const eStats = emitDiffEdges({ baseEdges: baseData.edges, headEdges: headData.edges, fileToId, hasDb, lines, edgeEvidence });
  lines.push(...OVERLAY_CLASS_DEFS);

  return {
    mermaidCode: lines.join("\n"),
    explanation: `Overlay diff (${baseData.commitSha.slice(0, 7)} → ${headData.commitSha.slice(0, 7)}): Green = +${added} files / +${eStats.added} links added · Red = −${removed} files / −${eStats.removed} links removed · Amber = ~${modified} modified.`,
    nodePaths,
    edgeEvidence,
    model: "static-ast-overlay",
  };
}
