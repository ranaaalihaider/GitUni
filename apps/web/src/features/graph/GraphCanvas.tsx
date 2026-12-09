"use client";

import { useEffect, useRef } from "react";
import cytoscape, { type Core } from "cytoscape";
import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import type { GraphEdgeRecord, GraphNodeRecord } from "@gituni/contracts";
import { Button } from "@/components/ui/Button";
import { buildDeterministicCytoscapeElements, CYTOSCAPE_STYLESHEET } from "./layout-and-styles";

export interface GraphCanvasProps {
  readonly nodes: readonly GraphNodeRecord[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly onSelectNode: (nodeId: string) => void;
  readonly onSelectEdge: (edgeId: string) => void;
}

export function GraphCanvas({ nodes, edges, onSelectNode, onSelectEdge }: GraphCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const elements = buildDeterministicCytoscapeElements(nodes, edges);
    const cy = cytoscape({
      container: containerRef.current,
      elements,
      style: CYTOSCAPE_STYLESHEET,
      layout: { name: "preset", fit: true, padding: 36 },
      minZoom: 0.15,
      maxZoom: 3,
    });
    cy.on("tap", "node", (evt) => onSelectNode(String(evt.target.id())));
    cy.on("tap", "edge", (evt) => onSelectEdge(String(evt.target.id())));
    cyRef.current = cy;
    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [nodes, edges, onSelectNode, onSelectEdge]);

  return (
    <div className="relative rounded-2xl border border-outline-variant/90 bg-surface-container-lowest bg-[radial-gradient(#D0D7DE_1px,transparent_1px)] [background-size:20px_20px] shadow-elevated overflow-hidden">
      <div className="absolute top-3.5 left-3.5 z-10 px-2.5 py-1 rounded-full bg-surface-container-lowest/90 backdrop-blur-md border border-outline-variant/80 shadow-sm text-label-sm text-on-surface-variant">
        Click any node or edge to inspect evidence
      </div>
      <div className="absolute top-3.5 right-3.5 z-10 flex items-center gap-1 bg-surface-container-lowest/90 backdrop-blur-md border border-outline-variant/80 rounded-xl p-1 shadow-card">
        <Button size="sm" variant="ghost" aria-label="Zoom in" onClick={() => cyRef.current?.zoom((cyRef.current?.zoom() ?? 1) * 1.25)}>
          <ZoomIn className="w-4 h-4" />
        </Button>
        <Button size="sm" variant="ghost" aria-label="Zoom out" onClick={() => cyRef.current?.zoom((cyRef.current?.zoom() ?? 1) * 0.8)}>
          <ZoomOut className="w-4 h-4" />
        </Button>
        <Button size="sm" variant="ghost" aria-label="Fit graph" onClick={() => cyRef.current?.fit(undefined, 36)}>
          <Maximize2 className="w-4 h-4" />
        </Button>
      </div>
      <div ref={containerRef} className="w-full h-[580px]" aria-label="Interactive dependency graph canvas" />
    </div>
  );
}
