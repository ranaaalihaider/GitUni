import type { GraphEdgeRecord, GraphNodeRecord } from "@gituni/contracts";
import type { DiagramSnapshotData } from "./types";
import { collectArchitecturalSignals, disambiguatedFileLabel } from "./arch-patterns";

function cleanNodeText(raw: string, maxLen = 36): string {
  const s = raw.replace(/[\r\n\t]+/g, " ").replace(/["'`<>[\]{}()|;]/g, "").replace(/\s+/g, " ").trim();
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s || "Module";
}

function edgePriority(e: GraphEdgeRecord, roleById: ReadonlyMap<string, string>): number {
  if (e.type === "api_call") return 1;
  if (e.type === "renders") return 2;
  const srcRole = roleById.get(e.source_id) ?? "";
  if (e.type === "calls" && (srcRole === "page" || srcRole === "layout" || srcRole === "route_handler")) return 3;
  if (e.is_violation && e.type !== "db_access") return 4;
  if (e.type === "calls") return 5;
  return 6;
}

function collapseDbAccessEdges(edges: readonly GraphEdgeRecord[]): string[] {
  const bySource = new Map<string, { models: Set<string>; violation: boolean }>();
  for (const e of edges) {
    if (e.type !== "db_access") continue;
    const modelName = e.target_id.split(":").pop() ?? e.target_id;
    const entry = bySource.get(e.source_id) ?? { models: new Set<string>(), violation: false };
    entry.models.add(modelName);
    if (e.is_violation) entry.violation = true;
    bySource.set(e.source_id, entry);
  }
  return Array.from(bySource.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([src, info]) => {
      const models = Array.from(info.models).sort().join(", ");
      return `- ${src} --[db_access${info.violation ? " !LAYER_VIOLATION" : ""}]--> Database (${models})`;
    });
}

function formatTieredFiles(files: readonly GraphNodeRecord[], routeVerbs: ReadonlyMap<string, readonly string[]>): string[] {
  const buckets: Record<string, GraphNodeRecord[]> = {
    "Pages & Layouts (MUST include all)": [],
    "UI Components & State": [],
    "API Routes & Controllers": [],
    "Domain Modules & Services": [],
    "Data & Shared": [],
  };
  for (const f of files.slice(0, 85)) {
    if (f.role === "page" || f.role === "layout") buckets["Pages & Layouts (MUST include all)"]!.push(f);
    else if (f.role === "route_handler" || f.layer === "api") buckets["API Routes & Controllers"]!.push(f);
    else if (f.layer === "presentation" || f.layer === "state") buckets["UI Components & State"]!.push(f);
    else if (f.layer === "data" || f.layer === "shared") buckets["Data & Shared"]!.push(f);
    else buckets["Domain Modules & Services"]!.push(f);
  }
  const out: string[] = [];
  for (const [title, list] of Object.entries(buckets)) {
    if (list.length === 0) continue;
    out.push(`${title} (${list.length}):`);
    for (const f of list) {
      const verbs = routeVerbs.get(f.id);
      const vStr = verbs?.length ? ` [${verbs.join(",")}]` : "";
      out.push(`- ${f.path} (role=${f.role}, layer=${f.layer}, zone=${f.execution_zone}, loc=${f.loc}${vStr})`);
    }
  }
  return out;
}

function formatCompactFlows(data: DiagramSnapshotData, roleById: ReadonlyMap<string, string>): string[] {
  const callPairs = new Set(
    data.edges
      .filter((e) => e.type === "calls" || e.type === "renders" || e.type === "api_call")
      .map((e) => `${e.source_id}|${e.target_id}`),
  );
  const bySource = new Map<string, Map<string, Set<string>>>();
  const sorted = data.edges
    .filter((e) => !e.meta.factual_barrel_hop && !e.is_type_only && e.type !== "external_use" && e.type !== "route_wraps" && e.type !== "db_access")
    .filter((e) => !(e.type === "imports_runtime" && callPairs.has(`${e.source_id}|${e.target_id}`)))
    .sort((a, b) => edgePriority(a, roleById) - edgePriority(b, roleById))
    .slice(0, 140);

  for (const e of sorted) {
    const kind = `${e.type}${e.is_violation ? "!" : ""}`;
    const m = bySource.get(e.source_id) ?? new Map<string, Set<string>>();
    const s = m.get(kind) ?? new Set<string>();
    s.add(e.target_id);
    m.set(kind, s);
    bySource.set(e.source_id, m);
  }
  return Array.from(bySource.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([src, groups]) => {
      const parts = Array.from(groups.entries()).map(([k, tgts]) => `${k}: ${Array.from(tgts).join(", ")}`);
      return `- ${src} -> ${parts.join(" ; ")}`;
    });
}

export function buildRepoArchitectureDigest(data: DiagramSnapshotData): string {
  const sig = collectArchitecturalSignals(data.nodes, data.edges, data.symbols);
  const files = data.nodes.filter((n) => n.kind === "file" && !n.is_test && !n.is_config);
  const roleById = new Map(files.map((f) => [f.id, f.role]));
  const flowLines = formatCompactFlows(data, roleById);
  const dbLines = collapseDbAccessEdges(data.edges);
  const dbModels = data.schemaEntities.filter((e) => e.kind.toLowerCase() !== "enum").map((e) => e.name).slice(0, 24);

  return [
    `Repository: ${data.repository.full_name} (${data.branch} @ ${data.commitSha.slice(0, 7)})`,
    `ORM/DB Stack: ${sig.dbStackLabel}`,
    ...formatTieredFiles(files, sig.routeVerbsByPath),
    `Key Runtime Flows (${flowLines.length} sources):`, ...flowLines,
    `Database Access Flows (${dbLines.length}):`, ...dbLines,
    `Database Models: ${dbModels.join(", ") || "None"}`,
  ].join("\n");
}

function hasEdgeBetween(mermaidCode: string, srcId: string, tgtId: string): boolean {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rx = new RegExp(`\\b${esc(srcId)}\\s*(?:-->|-.->|==>|--[^\\n>]+-->|-\\.[^\\n>]+\\.->)[^\\n]*\\b${esc(tgtId)}\\b`);
  return rx.test(mermaidCode);
}

function injectLinesIntoUiSubgraph(mermaidCode: string, nodeLines: readonly string[]): string {
  if (nodeLines.length === 0) return mermaidCode;
  const lines = mermaidCode.split("\n");
  const uiIdx = lines.findIndex((l) => /^\s*subgraph\b/i.test(l) && /user\s*interface|frontend|ui|pages/i.test(l));
  if (uiIdx >= 0) {
    lines.splice(uiIdx + 1, 0, ...nodeLines);
    return lines.join("\n");
  }
  lines.splice(1, 0, ...nodeLines);
  return lines.join("\n");
}

function appendBeforeClassDefs(mermaidCode: string, extraLines: readonly string[]): string {
  if (extraLines.length === 0) return mermaidCode;
  const lines = mermaidCode.split("\n");
  const clsIdx = lines.findIndex((l) => /^\s*classDef\b/.test(l));
  if (clsIdx >= 0) {
    lines.splice(clsIdx, 0, ...extraLines);
    return lines.join("\n");
  }
  return [...lines, ...extraLines].join("\n");
}

function isCriticalEdge(e: GraphEdgeRecord, roleById: ReadonlyMap<string, string>, layerById: ReadonlyMap<string, string>): boolean {
  if (e.meta.factual_barrel_hop || e.is_type_only) return false;
  if (e.type === "api_call" || e.type === "renders") return true;
  const srcRole = roleById.get(e.source_id) ?? "";
  const tgtLayer = layerById.get(e.target_id) ?? "";
  if (e.type === "calls" && (srcRole === "page" || srcRole === "layout" || srcRole === "route_handler")) return true;
  if (e.type === "imports_runtime" && srcRole === "page" && tgtLayer === "data") return true;
  return false;
}

function criticalEdgeLabel(e: GraphEdgeRecord): string {
  if (e.type === "api_call") return "fetches";
  if (e.type === "renders") return "renders";
  if (e.type === "imports_runtime") return "queries";
  return "calls";
}

export function ensureGitDiagramCompleteness(
  mermaidCode: string,
  nodePaths: Record<string, string>,
  data: DiagramSnapshotData,
): { mermaidCode: string; nodePaths: Record<string, string> } {
  const updatedPaths: Record<string, string> = { ...nodePaths };
  const pathToNodeId = new Map<string, string>();
  for (const [nid, p] of Object.entries(updatedPaths)) pathToNodeId.set(p, nid);

  const files = data.nodes.filter((n) => n.kind === "file" && !n.is_test && !n.is_config);
  const roleById = new Map(files.map((f) => [f.id, f.role]));
  const layerById = new Map(files.map((f) => [f.id, f.layer]));
  const pages = files.filter((f) => f.role === "page");

  const missingPageLines: string[] = [];
  if (pages.length <= 15) {
    pages.forEach((p, idx) => {
      if (pathToNodeId.has(p.path)) return;
      const nid = `PageNode_${idx}`;
      pathToNodeId.set(p.path, nid);
      updatedPaths[nid] = p.path;
      const label = cleanNodeText(disambiguatedFileLabel(p), 32);
      missingPageLines.push(`        ${nid}["${label}<br/>[${p.path}]"]:::frontend`);
    });
  }

  let patched = injectLinesIntoUiSubgraph(mermaidCode, missingPageLines);
  const missingEdges: string[] = [];
  const added = new Set<string>();
  for (const e of data.edges) {
    if (!isCriticalEdge(e, roleById, layerById)) continue;
    const srcId = pathToNodeId.get(e.source_id);
    const tgtId = pathToNodeId.get(e.target_id);
    if (!srcId || !tgtId || srcId === tgtId) continue;
    const key = `${srcId}|${tgtId}`;
    if (added.has(key) || hasEdgeBetween(patched, srcId, tgtId)) continue;
    added.add(key);
    const arrow = e.is_violation ? "-.->" : "-->";
    missingEdges.push(`    ${srcId} ${arrow}|"${criticalEdgeLabel(e)}"| ${tgtId}`);
  }

  patched = appendBeforeClassDefs(patched, missingEdges);
  return { mermaidCode: patched, nodePaths: updatedPaths };
}
