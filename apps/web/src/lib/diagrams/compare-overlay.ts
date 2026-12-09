import type { DiagramDefinitionV1, DiagramEdge, DiagramLegendItem, DiagramNode } from "@gituni/contracts";
import { DIFF_PALETTE, type DiagramSnapshotData } from "./types";

export function checkComparisonCompatibility(base: DiagramSnapshotData, head: DiagramSnapshotData): string | null {
  if (base.repository.id !== head.repository.id) return "REPOSITORY_MISMATCH";
  if (base.schemaVersion !== head.schemaVersion) return "SCHEMA_VERSION_DIFFERS";
  if (base.extractorVersion !== head.extractorVersion) return "EXTRACTOR_VERSION_DIFFERS";
  if (base.configHash !== head.configHash) return "CONFIG_DIFFERS";
  return null;
}

function applyNodeDiffStyle(node: DiagramNode, status: "added" | "removed" | "modified" | "unchanged"): DiagramNode {
  if (status === "unchanged") {
    return { ...node, diff_status: "unchanged", style: { ...node.style, opacity: 0.35 } };
  }
  const color = DIFF_PALETTE[status];
  const badge = status === "added" ? "✚" : status === "removed" ? "✖" : "✎";
  return {
    ...node,
    diff_status: status,
    style: { ...node.style, fill: color, stroke: color, dash: status === "removed", opacity: 1, badges: [badge, ...node.style.badges] },
  };
}

function applyEdgeDiffStyle(edge: DiagramEdge, status: "added" | "removed" | "modified" | "unchanged"): DiagramEdge {
  if (status === "unchanged") {
    return { ...edge, diff_status: "unchanged", style: { ...edge.style, color: DIFF_PALETTE.unchanged } };
  }
  return {
    ...edge,
    diff_status: status,
    style: { ...edge.style, color: DIFF_PALETTE[status], dash: status === "removed" || edge.style.dash },
  };
}

function overlayNodes(baseNodesList: readonly DiagramNode[], headNodesList: readonly DiagramNode[]) {
  const baseMap = new Map(baseNodesList.map((n) => [n.id, n]));
  const headMap = new Map(headNodesList.map((n) => [n.id, n]));
  const merged: DiagramNode[] = [];
  let added = 0;
  let removed = 0;
  let modified = 0;
  for (const hn of headNodesList) {
    const bn = baseMap.get(hn.id);
    if (!bn) { added += 1; merged.push(applyNodeDiffStyle(hn, "added")); }
    else if (JSON.stringify(bn.attrs) !== JSON.stringify(hn.attrs) || bn.label !== hn.label) { modified += 1; merged.push(applyNodeDiffStyle(hn, "modified")); }
    else merged.push(applyNodeDiffStyle(hn, "unchanged"));
  }
  for (const bn of baseNodesList) if (!headMap.has(bn.id)) { removed += 1; merged.push(applyNodeDiffStyle(bn, "removed")); }
  return { nodes: merged.sort((a, b) => a.id.localeCompare(b.id)), added, removed, modified };
}

function overlayEdges(baseEdgesList: readonly DiagramEdge[], headEdgesList: readonly DiagramEdge[]) {
  const ek = (e: DiagramEdge) => `${e.source}|${e.target}|${e.kind}`;
  const baseMap = new Map(baseEdgesList.map((e) => [ek(e), e]));
  const headMap = new Map(headEdgesList.map((e) => [ek(e), e]));
  const merged: DiagramEdge[] = [];
  let added = 0;
  let removed = 0;
  let modified = 0;
  for (const he of headEdgesList) {
    const be = baseMap.get(ek(he));
    if (!be) { added += 1; merged.push(applyEdgeDiffStyle(he, "added")); }
    else if (be.weight !== he.weight || be.attrs.is_violation !== he.attrs.is_violation || be.attrs.severity !== he.attrs.severity) { modified += 1; merged.push(applyEdgeDiffStyle(he, "modified")); }
    else merged.push(applyEdgeDiffStyle(he, "unchanged"));
  }
  for (const be of baseEdgesList) if (!headMap.has(ek(be))) { removed += 1; merged.push(applyEdgeDiffStyle(be, "removed")); }
  return { edges: merged.sort((a, b) => a.id.localeCompare(b.id)), added, removed, modified };
}

export function applyComparisonOverlay(baseDef: DiagramDefinitionV1, headDef: DiagramDefinitionV1): DiagramDefinitionV1 {
  const nRes = overlayNodes(baseDef.nodes, headDef.nodes);
  const eRes = overlayEdges(baseDef.edges, headDef.edges);
  const diffLegend: DiagramLegendItem[] = [
    { kind: "color", label: "Added (✚)", value: DIFF_PALETTE.added },
    { kind: "color", label: "Removed (✖)", value: DIFF_PALETTE.removed },
    { kind: "color", label: "Modified (✎)", value: DIFF_PALETTE.modified },
    { kind: "color", label: "Unchanged (faded)", value: DIFF_PALETTE.unchanged },
  ];
  return {
    ...headDef,
    nodes: nRes.nodes,
    edges: eRes.edges,
    legend: { items: diffLegend },
    stats: { total_nodes: nRes.nodes.length, shown_nodes: nRes.nodes.length, total_edges: eRes.edges.length, shown_edges: eRes.edges.length },
    summary: { nodesAdded: nRes.added, nodesRemoved: nRes.removed, nodesModified: nRes.modified, edgesAdded: eRes.added, edgesRemoved: eRes.removed, edgesModified: eRes.modified },
  };
}
