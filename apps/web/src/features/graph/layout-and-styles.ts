import type { ElementDefinition, StylesheetJson } from "cytoscape";
import type { GraphEdgeRecord, GraphLayer, GraphNodeRecord } from "@gituni/contracts";

export const LAYER_COLORS: Readonly<Record<GraphLayer, string>> = {
  presentation: "#0969DA",
  state: "#8250DF",
  api: "#1A7F37",
  logic: "#BF8700",
  data: "#CF222E",
  shared: "#57606A",
  unknown: "#8C959F",
};

const LAYER_ROW_INDEX: Readonly<Record<GraphLayer, number>> = {
  presentation: 0,
  state: 1,
  api: 2,
  logic: 3,
  data: 4,
  shared: 5,
  unknown: 6,
};

function nodeToElement(n: GraphNodeRecord, offset: number, idx: number, cols: number): ElementDefinition {
  const col = idx % cols;
  const subRow = Math.floor(idx / cols);
  return {
    data: {
      id: n.id, label: n.label, layer: n.layer, kind: n.kind,
      color: n.kind === "external_package" ? "#6E7781" : n.kind === "db_model" ? "#A40E26" : LAYER_COLORS[n.layer],
      size: n.is_god ? 42 : n.is_hub ? 34 : n.kind === "file" ? 26 : 22,
      inCycle: n.in_cycle ? "yes" : "no",
      hasViolation: n.violation_count > 0 ? "yes" : "no",
    },
    position: { x: col * 190 + (subRow % 2) * 45, y: offset + subRow * 90 },
  };
}

export function buildDeterministicCytoscapeElements(nodes: readonly GraphNodeRecord[], edges: readonly GraphEdgeRecord[]): ElementDefinition[] {
  const byRow = new Map<number, GraphNodeRecord[]>();
  for (const n of [...nodes].sort((a, b) => a.id.localeCompare(b.id))) {
    const row = n.kind === "external_package" ? 7 : n.kind === "db_model" ? 4 : (LAYER_ROW_INDEX[n.layer] ?? 6);
    const list = byRow.get(row) ?? [];
    list.push(n);
    byRow.set(row, list);
  }
  const nodeElements: ElementDefinition[] = [];
  const visibleIds = new Set<string>();
  let offset = 0;
  for (const [, rowNodes] of [...byRow.entries()].sort((a, b) => a[0] - b[0])) {
    const cols = Math.max(1, Math.min(8, Math.ceil(Math.sqrt(rowNodes.length * 2))));
    rowNodes.forEach((n, idx) => { visibleIds.add(n.id); nodeElements.push(nodeToElement(n, offset, idx, cols)); });
    offset += Math.ceil(rowNodes.length / cols) * 90 + 80;
  }
  const edgeElements: ElementDefinition[] = edges
    .filter((e) => !e.meta.factual_barrel_hop && visibleIds.has(e.source_id) && visibleIds.has(e.target_id))
    .map((e) => ({ data: { id: e.id, source: e.source_id, target: e.target_id, type: e.type, weight: e.weight, isViolation: e.is_violation ? (e.is_estimated ? "review" : "yes") : "no", isDashed: e.is_type_only || e.is_dynamic ? "yes" : "no" } }));
  return [...nodeElements, ...edgeElements];
}

export const CYTOSCAPE_STYLESHEET: StylesheetJson = [
  {
    selector: "node",
    style: {
      "background-color": "data(color)",
      label: "data(label)",
      color: "#1F2328",
      "font-size": 10,
      "font-family": "JetBrains Mono, ui-monospace, monospace",
      "text-valign": "bottom",
      "text-margin-y": 5,
      width: "data(size)",
      height: "data(size)",
      "border-width": 2,
      "border-color": "#FFFFFF",
    },
  },
  { selector: 'node[kind = "db_model"]', style: { shape: "barrel" } },
  { selector: 'node[kind = "external_package"]', style: { shape: "diamond" } },
  { selector: 'node[inCycle = "yes"]', style: { "border-width": 4, "border-color": "#D4A72C" } },
  { selector: 'node[hasViolation = "yes"]', style: { "border-width": 4, "border-color": "#CF222E" } },
  { selector: "node:selected", style: { "border-width": 4, "border-color": "#0969DA" } },
  {
    selector: "edge",
    style: {
      width: 1.5,
      "line-color": "#8C959F",
      "target-arrow-color": "#8C959F",
      "target-arrow-shape": "triangle",
      "curve-style": "bezier",
      opacity: 0.72,
    },
  },
  { selector: 'edge[isDashed = "yes"]', style: { "line-style": "dashed", opacity: 0.5 } },
  {
    selector: 'edge[isViolation = "yes"]',
    style: { width: 3, "line-color": "#CF222E", "target-arrow-color": "#CF222E", opacity: 0.95 },
  },
  { selector: 'edge[isViolation = "review"]', style: { width: 2.5, "line-color": "#B45309", "target-arrow-color": "#B45309", "line-style": "dashed", opacity: 0.95 } },
  { selector: "edge:selected", style: { width: 3.5, "line-color": "#0969DA", "target-arrow-color": "#0969DA", opacity: 1 } },
];
