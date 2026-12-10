import type { DiagramDefinitionV1, DiagramEdge, DiagramNode } from "@gituni/contracts";

export interface CompiledMermaidDiagram {
  readonly code: string;
  readonly idToDiagramNode: Readonly<Record<string, string>>;
  readonly orderedEdges: readonly DiagramEdge[];
  readonly truncated: boolean;
  readonly renderedNodes: number;
  readonly renderedEdges: number;
}

const FLOW_MAX_NODES = 85;
const FLOW_MAX_EDGES = 175;
const ER_MAX_NODES = 60;
const CLASS_MAX_NODES = 64;

const GROUP_TITLES: Readonly<Record<string, string>> = {
  presentation: "1. Presentation & UI Layer",
  state: "2. State & Hooks Layer",
  api: "3. API & Route Handlers",
  logic: "4. Controllers, Services & Domain Logic",
  data: "5. Data, Repositories & ORM Layer",
  shared: "6. Shared Utilities & Contracts",
  unknown: "7. Supporting Modules",
  client: "Client Execution Zone ('use client')",
  server: "Server Execution Zone (RSC / API / DB)",
};

function cleanText(raw: string, maxLen = 44): string {
  const cleaned = raw.replace(/[\r\n\t]+/g, " ").replace(/["'`<>[\]{}()|;]/g, "").replace(/\s+/g, " ").trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned || "node";
}

function cleanIdentifier(raw: string, fallback: string): string {
  const stripped = raw.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^_+/, "");
  if (!stripped) return fallback;
  return /^[0-9]/.test(stripped) ? `T_${stripped}` : stripped;
}

function formatMermaidClassMember(raw: string, isMethod: boolean): string {
  const vis = /^[+\-#]/.test(raw) ? raw[0]! : "+";
  const safe = raw.replace(/^[+\-#]/, "").trim().replace(/<([^<>]+)>/g, "~$1~").replace(/[{}|;"'`[\]]/g, "").replace(/\s+/g, " ").trim();
  if (!isMethod) {
    const [namePart, typePart] = safe.split(":").map((s) => s.trim());
    const cleanName = cleanIdentifier(namePart ?? "field", "field").slice(0, 26);
    const cleanType = typePart ? typePart.replace(/[^a-zA-Z0-9_~?, ]/g, "").trim().slice(0, 22) : "";
    return cleanType ? `${vis}${cleanName} : ${cleanType}` : `${vis}${cleanName}`;
  }
  const pStart = safe.indexOf("(");
  const pEnd = safe.lastIndexOf(")");
  const fnName = cleanIdentifier(pStart > 0 ? safe.slice(0, pStart) : safe.replace(/\(\)$/, ""), "method").slice(0, 26);
  const cleanParams = (pStart > 0 && pEnd > pStart ? safe.slice(pStart + 1, pEnd) : "").replace(/[^a-zA-Z0-9_:,?~ ]/g, "").trim().slice(0, 34);
  const cleanRet = (pEnd > 0 ? safe.slice(pEnd + 1).replace(/^:\s*/, "") : "").replace(/[^a-zA-Z0-9_~?]/g, "").trim().slice(0, 28);
  return cleanRet ? `${vis}${fnName}(${cleanParams}) ${cleanRet}` : `${vis}${fnName}(${cleanParams})`;
}

function selectTopNodesAndEdges(
  def: DiagramDefinitionV1,
  maxNodes: number,
  maxEdges: number
): { readonly nodes: readonly DiagramNode[]; readonly edges: readonly DiagramEdge[]; readonly truncated: boolean } {
  if (def.nodes.length <= maxNodes && def.edges.length <= maxEdges) {
    return { nodes: def.nodes, edges: def.edges, truncated: false };
  }
  const degree = new Map<string, number>();
  for (const e of def.edges) {
    degree.set(e.source, (degree.get(e.source) ?? 0) + e.weight);
    degree.set(e.target, (degree.get(e.target) ?? 0) + e.weight);
  }
  const rankedNodes = [...def.nodes]
    .sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || a.id.localeCompare(b.id))
    .slice(0, maxNodes);
  const kept = new Set(rankedNodes.map((n) => n.id));
  const keptEdges = def.edges
    .filter((e) => kept.has(e.source) && kept.has(e.target))
    .sort((a, b) => Number(Boolean(b.attrs.is_violation)) - Number(Boolean(a.attrs.is_violation)) || b.weight - a.weight)
    .slice(0, maxEdges);
  return { nodes: rankedNodes, edges: keptEdges, truncated: rankedNodes.length < def.nodes.length || keptEdges.length < def.edges.length };
}

const CLASS_STYLE_BY_STEREO: Readonly<Record<string, { readonly fill: string; readonly stroke: string }>> = {
  interface: { fill: "#DCFCE7", stroke: "#16A34A" },
  enum: { fill: "#FEF3C7", stroke: "#D97706" },
  type: { fill: "#F3E8FF", stroke: "#7C3AED" },
  service: { fill: "#CFFAFE", stroke: "#0891B2" },
  repository: { fill: "#E0F2FE", stroke: "#0284C7" },
  monolith: { fill: "#FFE4E6", stroke: "#E11D48" },
  entity: { fill: "#FEF3C7", stroke: "#B45309" },
};

function compileClassMermaid(def: DiagramDefinitionV1): CompiledMermaidDiagram {
  const { nodes, edges, truncated } = selectTopNodesAndEdges(def, CLASS_MAX_NODES, 150);
  const lines: string[] = ["classDiagram"];
  const idToDiagramNode: Record<string, string> = {};
  const nodeToClassId = new Map<string, string>();
  const usedIds = new Set<string>();

  nodes.forEach((n, idx) => {
    let cid = cleanIdentifier(n.label, `Type_${idx}`);
    while (usedIds.has(cid)) cid = `${cid}_${idx}`;
    usedIds.add(cid);
    nodeToClassId.set(n.id, cid);
    idToDiagramNode[cid] = n.id;

    const stereo = String(n.attrs.stereotype ?? "class");
    const members = Array.isArray(n.attrs.members) ? (n.attrs.members as string[]).slice(0, 14) : [];
    const methods = Array.isArray(n.attrs.methods) ? (n.attrs.methods as string[]).slice(0, 12) : [];
    lines.push(`  class ${cid} {`);
    lines.push(`    <<${cleanText(stereo, 18)}>>`);
    for (const m of members) lines.push(`    ${formatMermaidClassMember(m, false)}`);
    for (const fn of methods) lines.push(`    ${formatMermaidClassMember(fn, true)}`);
    lines.push("  }");

    const palette = CLASS_STYLE_BY_STEREO[stereo] ?? { fill: "#DBEAFE", stroke: "#2563EB" };
    lines.push(`  style ${cid} fill:${palette.fill},stroke:${palette.stroke},stroke-width:1.5px,color:#1F2328`);
  });

  const orderedEdges: DiagramEdge[] = [];
  for (const e of edges) {
    const src = nodeToClassId.get(e.source);
    const tgt = nodeToClassId.get(e.target);
    if (!src || !tgt || src === tgt) continue;
    orderedEdges.push(e);
    if (e.kind === "extends") lines.push(`  ${tgt} <|-- ${src} : extends`);
    else if (e.kind === "implements") lines.push(`  ${tgt} <|.. ${src} : implements`);
    else if (e.kind === "composes") lines.push(`  ${src} *-- ${tgt} : composes`);
    else if (e.kind === "queries") lines.push(`  ${src} ..> ${tgt} : queries`);
    else lines.push(`  ${src} ..> ${tgt} : uses`);
  }

  return { code: lines.join("\n"), idToDiagramNode, orderedEdges, truncated, renderedNodes: nodes.length, renderedEdges: orderedEdges.length };
}

function compileErMermaid(def: DiagramDefinitionV1): CompiledMermaidDiagram {
  const { nodes, edges, truncated } = selectTopNodesAndEdges(def, ER_MAX_NODES, 160);
  const lines: string[] = ["erDiagram"];
  const idToDiagramNode: Record<string, string> = {};
  const nodeToEntity = new Map<string, string>();
  const used = new Set<string>();

  nodes.forEach((n, idx) => {
    const rawName = String(n.attrs.entity ?? n.label.split(" ")[0] ?? `Entity_${idx}`);
    let eid = cleanIdentifier(rawName, `Entity_${idx}`);
    while (used.has(eid)) eid = `${eid}_${idx}`;
    used.add(eid);
    nodeToEntity.set(n.id, eid);
    idToDiagramNode[eid] = n.id;

    const rawFields = Array.isArray(n.attrs.fields) ? (n.attrs.fields as string[]).slice(0, 12) : [];
    if (rawFields.length === 0) {
      lines.push(`  ${eid}`);
    } else {
      lines.push(`  ${eid} {`);
      for (const f of rawFields) {
        const isPk = f.startsWith("PK ");
        const rest = isPk ? f.slice(3) : f;
        const [fname, ftype] = rest.split(":").map((p) => p.trim());
        const safeT = cleanIdentifier(ftype ?? "string", "string").slice(0, 18);
        const safeN = cleanIdentifier(fname ?? "field", "field").slice(0, 22);
        lines.push(`    ${safeT} ${safeN}${isPk ? " PK" : ""}`);
      }
      lines.push("  }");
    }
  });

  const orderedEdges: DiagramEdge[] = [];
  for (const e of edges) {
    const src = nodeToEntity.get(e.source);
    const tgt = nodeToEntity.get(e.target);
    if (!src || !tgt) continue;
    orderedEdges.push(e);
    const k = e.kind.toLowerCase();
    const rel = k === "1:1" || k === "one_to_one" ? "||--||" : k === "n:m" || k === "many_to_many" ? "}o--o{" : k === "n:1" || k === "many_to_one" ? "}o--||" : "||--o{";
    lines.push(`  ${src} ${rel} ${tgt} : "${cleanText(String(e.attrs.label ?? e.kind), 22)}"`);
  }

  return { code: lines.join("\n"), idToDiagramNode, orderedEdges, truncated, renderedNodes: nodes.length, renderedEdges: orderedEdges.length };
}

function resolveGroupBucket(def: DiagramDefinitionV1, node: DiagramNode): string {
  if (def.diagram_type === "layered_architecture") return String(node.attrs.layer ?? "unknown");
  if (def.diagram_type === "server_client_boundary") return String(node.attrs.subzone ?? node.group ?? node.attrs.zone ?? "shared");
  if (node.group) return node.group.replace(/^dir:|^band:|^zone:/, "") || "root";
  const pathStr = String(node.attrs.path ?? node.source_ids[0] ?? "");
  const parts = pathStr.split("/").filter(Boolean);
  return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : parts[0] ?? "root";
}

function pickFlowClass(node: DiagramNode): string {
  if (node.diff_status === "added") return "diffAdded";
  if (node.diff_status === "removed") return "diffRemoved";
  if (node.diff_status === "modified") return "diffModified";
  if (node.style.badges.includes("G") || node.style.badges.includes("risk")) return "violation";
  if (node.kind === "entity") return "data";
  const layer = String(node.attrs.layer ?? "");
  if (["presentation", "api", "logic", "state", "data", "shared"].includes(layer)) return layer;
  if (node.kind === "folder") return "shared";
  return "presentation";
}

function appendFlowClassDefs(lines: string[]): void {
  lines.push("  classDef presentation fill:#DBEAFE,stroke:#2563EB,color:#1E3A8A,stroke-width:1.5px");
  lines.push("  classDef api fill:#CFFAFE,stroke:#0891B2,color:#164E63,stroke-width:1.5px");
  lines.push("  classDef logic fill:#DCFCE7,stroke:#16A34A,color:#14532D,stroke-width:1.5px");
  lines.push("  classDef state fill:#F3E8FF,stroke:#7C3AED,color:#4C1D95,stroke-width:1.5px");
  lines.push("  classDef data fill:#FEF3C7,stroke:#D97706,color:#78350F,stroke-width:1.5px");
  lines.push("  classDef shared fill:#F1F5F9,stroke:#64748B,color:#1E293B,stroke-width:1.5px");
  lines.push("  classDef violation fill:#FEE2E2,stroke:#DC2626,color:#7F1D1D,stroke-width:2.5px");
  lines.push("  classDef diffAdded fill:#DCFCE7,stroke:#15803D,color:#14532D,stroke-width:2.5px");
  lines.push("  classDef diffRemoved fill:#FEE2E2,stroke:#B91C1C,color:#7F1D1D,stroke-dasharray:5 3");
  lines.push("  classDef diffModified fill:#FEF3C7,stroke:#B45309,color:#78350F,stroke-width:2px");
}

function formatFlowEdgeCaption(def: DiagramDefinitionV1, e: DiagramEdge): string {
  let base = e.kind;
  if (def.diagram_type === "server_client_boundary") {
    if (e.kind === "renders") base = "RSC → Client";
    else if (e.kind === "api_call") base = "fetch() API";
    else if (e.kind === "server_action_call") base = "Server Action";
    else if (e.kind === "db_access") base = "Prisma/DB";
  }
  const violTag = e.attrs.is_violation && e.attrs.severity ? " · VIOLATION" : "";
  const countSuffix = e.count > 1 ? ` x${e.count}` : "";
  return cleanText(`${base}${countSuffix}${violTag}`, 30);
}

function emitFlowchartEdges(def: DiagramDefinitionV1, edges: readonly DiagramEdge[], nodeToMermaidId: ReadonlyMap<string, string>, lines: string[]): DiagramEdge[] {
  const emitted: DiagramEdge[] = [];
  for (const e of edges) {
    const src = nodeToMermaidId.get(e.source);
    const tgt = nodeToMermaidId.get(e.target);
    if (!src || !tgt || src === tgt) continue;
    const arrow = e.style.dash ? "-.->" : "-->";
    const edgeLabel = formatFlowEdgeCaption(def, e);
    lines.push(`  ${src} ${arrow}|"${edgeLabel}"| ${tgt}`);
    if (e.attrs.is_violation || def.diagram_type === "circular_dependency") {
      lines.push(`  linkStyle ${emitted.length} stroke:#DC2626,stroke-width:2.5px`);
    }
    emitted.push(e);
  }
  return emitted;
}

function compileFlowchartMermaid(def: DiagramDefinitionV1): CompiledMermaidDiagram {
  const { nodes, edges, truncated } = selectTopNodesAndEdges(def, FLOW_MAX_NODES, FLOW_MAX_EDGES);
  const dir = def.view.layout.direction === "LR" ? "LR" : "TD";
  const lines: string[] = [`flowchart ${dir}`];
  const idToDiagramNode: Record<string, string> = {};
  const nodeToMermaidId = new Map<string, string>();
  const buckets = new Map<string, Array<{ readonly mid: string; readonly node: DiagramNode }>>();

  nodes.forEach((n, idx) => {
    const mid = `N${idx}`;
    nodeToMermaidId.set(n.id, mid);
    idToDiagramNode[mid] = n.id;
    const bucket = resolveGroupBucket(def, n);
    const list = buckets.get(bucket) ?? [];
    list.push({ mid, node: n });
    buckets.set(bucket, list);
  });

  const useSubgraphs = def.diagram_type !== "folder_structure" && buckets.size > 1 && buckets.size <= 14;
  let sgIdx = 0;
  const sortedBuckets = [...buckets.entries()].sort((a, b) => (GROUP_TITLES[a[0]] ?? a[0]).localeCompare(GROUP_TITLES[b[0]] ?? b[0]));
  for (const [bucket, items] of sortedBuckets) {
    if (useSubgraphs) {
      const title = cleanText(GROUP_TITLES[bucket] ?? bucket, 42);
      lines.push(`  subgraph SG${sgIdx}["${title}"]`);
      sgIdx += 1;
    }
    for (const { mid, node } of items) {
      const badgeStr = node.style.badges.length > 0 ? ` [${node.style.badges.join("")}]` : "";
      const label = cleanText(`${node.label}${badgeStr}`, 44);
      const shape = node.kind === "entity" ? `[("${label}")]` : node.kind === "group" ? `[["${label}"]]` : `("${label}")`;
      lines.push(`${useSubgraphs ? "    " : "  "}${mid}${shape}`);
    }
    if (useSubgraphs) lines.push("  end");
  }

  const orderedEdges = emitFlowchartEdges(def, edges, nodeToMermaidId, lines);
  appendFlowClassDefs(lines);
  for (const n of nodes) lines.push(`  class ${nodeToMermaidId.get(n.id)!} ${pickFlowClass(n)}`);

  return { code: lines.join("\n"), idToDiagramNode, orderedEdges, truncated, renderedNodes: nodes.length, renderedEdges: orderedEdges.length };
}

function compileSequenceMermaid(def: DiagramDefinitionV1): CompiledMermaidDiagram {
  const { nodes, edges, truncated } = selectTopNodesAndEdges(def, 26, 60);
  const lines: string[] = ["sequenceDiagram", "  autonumber"];
  const idToDiagramNode: Record<string, string> = {};
  const nodeToPid = new Map<string, string>();
  const rankOf = (n: DiagramNode) => {
    if (n.kind === "entity") return 4;
    const layer = String(n.attrs.layer ?? "");
    if (layer === "presentation" || layer === "state") return 0;
    if (layer === "api") return 1;
    if (layer === "logic") return 2;
    return 3;
  };
  const ordered = [...nodes].sort((a, b) => rankOf(a) - rankOf(b) || a.label.localeCompare(b.label));
  ordered.forEach((n, idx) => {
    const pid = `P${idx}`;
    nodeToPid.set(n.id, pid);
    idToDiagramNode[pid] = n.id;
    lines.push(`  participant ${pid} as ${cleanText(n.label, 32)}`);
  });
  const edgePriority = (k: string) => (k === "api_call" || k === "server_action_call" ? 0 : k === "db_access" ? 2 : 1);
  const orderedEdges = [...edges].sort((a, b) => edgePriority(a.kind) - edgePriority(b.kind));
  const emittedEdges: DiagramEdge[] = [];
  for (const e of orderedEdges) {
    const src = nodeToPid.get(e.source);
    const tgt = nodeToPid.get(e.target);
    if (!src || !tgt || src === tgt) continue;
    emittedEdges.push(e);
    const arrow = e.kind === "db_access" ? "->>" : e.style.dash ? "-->>" : "->>";
    lines.push(`  ${src}${arrow}${tgt}: ${cleanText(e.kind, 24)}`);
  }
  return { code: lines.join("\n"), idToDiagramNode, orderedEdges: emittedEdges, truncated, renderedNodes: ordered.length, renderedEdges: emittedEdges.length };
}

export function compileGitDiagramMermaid(def: DiagramDefinitionV1): CompiledMermaidDiagram {
  if (def.diagram_type === "class") return compileClassMermaid(def);
  if (def.diagram_type === "er") return compileErMermaid(def);
  if (def.diagram_type === "api_request_sequence") return compileSequenceMermaid(def);
  return compileFlowchartMermaid(def);
}
