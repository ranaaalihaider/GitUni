"use client";

import { useEffect, useImperativeHandle, useRef, forwardRef } from "react";
import cytoscape, { type Core, type ElementDefinition, type StylesheetJson } from "cytoscape";
import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import type { DiagramDefinitionV1 } from "@gituni/contracts";
import { Button } from "@/components/ui/Button";

export interface DiagramCanvasHandle {
  readonly exportPngDataUrl: () => string | null;
}

export interface DiagramCanvasProps {
  readonly definition: DiagramDefinitionV1;
  readonly focusNodeId: string | null;
  readonly focusHops: 0 | 1 | 2;
  readonly pathTargetId: string | null;
  readonly onSelectNode: (nodeId: string, sourceIds: readonly string[]) => void;
  readonly onSelectEdge: (edgeId: string, underlyingIds: readonly string[]) => void;
  readonly onToggleGroup: (groupId: string) => void;
}

const STYLE: StylesheetJson = [
  {
    selector: "node",
    style: {
      "background-color": "data(fill)",
      "border-color": "data(stroke)",
      "border-width": 2,
      label: "data(label)",
      color: "#1F2328",
      "font-size": 10,
      "font-family": "JetBrains Mono, ui-monospace, monospace",
      "text-valign": "bottom",
      "text-margin-y": 5,
      width: "data(size)",
      height: "data(size)",
      opacity: 1,
    },
  },
  { selector: 'node[faded = "yes"]', style: { opacity: 0.4 } },
  { selector: 'node[shape = "rectangle"]', style: { shape: "rectangle" } },
  { selector: 'node[shape = "barrel"]', style: { shape: "barrel" } },
  { selector: 'node[shape = "diamond"]', style: { shape: "diamond" } },
  { selector: 'node[dash = "yes"]', style: { "border-style": "dashed" } },
  { selector: "node.dimmed", style: { opacity: 0.16 } },
  { selector: "node.path-hit", style: { "border-width": 4, "border-color": "#0969DA" } },
  {
    selector: "edge",
    style: {
      width: "data(width)",
      "line-color": "data(color)",
      "target-arrow-color": "data(color)",
      "target-arrow-shape": "triangle",
      "curve-style": "bezier",
      opacity: 0.8,
    },
  },
  { selector: 'edge[dash = "yes"]', style: { "line-style": "dashed" } },
  { selector: "edge.dimmed", style: { opacity: 0.1 } },
  { selector: "edge.path-hit", style: { width: 4, "line-color": "#0969DA", "target-arrow-color": "#0969DA", opacity: 1 } },
];

function toElements(def: DiagramDefinitionV1): ElementDefinition[] {
  const nodes: ElementDefinition[] = def.nodes.map((n) => ({
    data: {
      id: n.id, label: n.style.badges.length > 0 ? `${n.label} [${n.style.badges.join("")}]` : n.label,
      fill: n.style.fill, stroke: n.style.stroke, shape: n.style.shape, size: n.size,
      faded: n.style.opacity < 0.7 ? "yes" : "no", dash: n.style.dash ? "yes" : "no", kind: n.kind,
    },
    position: n.position,
  }));
  const edges: ElementDefinition[] = def.edges.map((e) => ({
    data: { id: e.id, source: e.source, target: e.target, color: e.style.color, width: e.style.width, dash: e.style.dash ? "yes" : "no" },
  }));
  return [...nodes, ...edges];
}

function applyFocusAndPath(cy: Core, focusNodeId: string | null, focusHops: 0 | 1 | 2, pathTargetId: string | null): void {
  cy.elements().removeClass("dimmed path-hit");
  if (!focusNodeId) return;
  const start = cy.getElementById(focusNodeId);
  if (start.empty()) return;

  if (pathTargetId && pathTargetId !== focusNodeId) {
    const target = cy.getElementById(pathTargetId);
    if (!target.empty()) {
      const aStar = cy.elements().aStar({ root: start, goal: target, directed: true });
      if (aStar.found) {
        cy.elements().addClass("dimmed");
        aStar.path.removeClass("dimmed").addClass("path-hit");
        return;
      }
    }
  }
  if (focusHops > 0) {
    let neighborhood = start.closedNeighborhood();
    if (focusHops === 2) neighborhood = neighborhood.closedNeighborhood();
    cy.elements().not(neighborhood).addClass("dimmed");
  }
}

function handleCanvasKey(cy: Core | null, key: string): void {
  if (!cy) return;
  if (key === "+" || key === "=") cy.zoom(cy.zoom() * 1.2);
  else if (key === "-") cy.zoom(cy.zoom() * 0.8);
  else if (key === "0") cy.fit(undefined, 40);
  else if (key === "ArrowLeft") cy.panBy({ x: 40, y: 0 });
  else if (key === "ArrowRight") cy.panBy({ x: -40, y: 0 });
  else if (key === "ArrowUp") cy.panBy({ x: 0, y: 40 });
  else if (key === "ArrowDown") cy.panBy({ x: 0, y: -40 });
}

export const DiagramCanvas = forwardRef<DiagramCanvasHandle, DiagramCanvasProps>(function DiagramCanvas(
  { definition, focusNodeId, focusHops, pathTargetId, onSelectNode, onSelectEdge, onToggleGroup },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);

  useImperativeHandle(ref, () => ({
    exportPngDataUrl: () => cyRef.current?.png({ scale: 2, full: true, maxWidth: 4096, maxHeight: 4096, bg: "#FFFFFF" }) ?? null,
  }));

  useEffect(() => {
    if (!containerRef.current) return;
    const nodeSourceMap = new Map(definition.nodes.map((n) => [n.id, n]));
    const edgeSourceMap = new Map(definition.edges.map((e) => [e.id, e]));
    const cy = cytoscape({ container: containerRef.current, elements: toElements(definition), style: STYLE, layout: { name: "preset", fit: true, padding: 40 }, minZoom: 0.15, maxZoom: 3 });
    cy.on("tap", "node", (evt) => { const n = nodeSourceMap.get(String(evt.target.id())); if (n) onSelectNode(n.id, n.source_ids); });
    cy.on("dbltap", "node", (evt) => { const n = nodeSourceMap.get(String(evt.target.id())); if (n?.kind === "group") onToggleGroup(n.id); });
    cy.on("tap", "edge", (evt) => { const e = edgeSourceMap.get(String(evt.target.id())); if (e) onSelectEdge(e.id, e.underlying_edge_ids); });
    cyRef.current = cy;
    return () => { cy.destroy(); cyRef.current = null; };
  }, [definition, onSelectNode, onSelectEdge, onToggleGroup]);

  useEffect(() => { if (cyRef.current) applyFocusAndPath(cyRef.current, focusNodeId, focusHops, pathTargetId); }, [focusNodeId, focusHops, pathTargetId]);

  return (
    <div tabIndex={0} onKeyDown={(e) => handleCanvasKey(cyRef.current, e.key)} aria-label="Interactive architecture diagram canvas" className="relative rounded-2xl border border-outline-variant/90 bg-surface-container-lowest bg-[radial-gradient(#D0D7DE_1px,transparent_1px)] [background-size:20px_20px] shadow-elevated overflow-hidden focus:outline-none focus:ring-2 focus:ring-secondary">
      <div className="absolute top-3.5 left-3.5 z-10 px-2.5 py-1 rounded-full bg-surface-container-lowest/90 backdrop-blur-md border border-outline-variant/80 shadow-sm text-label-sm text-on-surface-variant">
        Click to inspect · Double-click group to expand · Keys: + / − / 0
      </div>
      <div className="absolute top-3.5 right-3.5 z-10 flex items-center gap-1 bg-surface-container-lowest/90 backdrop-blur-md border border-outline-variant/80 rounded-xl p-1 shadow-card">
        <Button size="sm" variant="ghost" aria-label="Zoom in" onClick={() => cyRef.current?.zoom((cyRef.current?.zoom() ?? 1) * 1.25)}><ZoomIn className="w-4 h-4" /></Button>
        <Button size="sm" variant="ghost" aria-label="Zoom out" onClick={() => cyRef.current?.zoom((cyRef.current?.zoom() ?? 1) * 0.8)}><ZoomOut className="w-4 h-4" /></Button>
        <Button size="sm" variant="ghost" aria-label="Fit diagram" onClick={() => cyRef.current?.fit(undefined, 40)}><Maximize2 className="w-4 h-4" /></Button>
      </div>
      <div ref={containerRef} className="w-full h-[580px]" />
    </div>
  );
});
