"use client";

import { Download, Search } from "lucide-react";
import type { DiagramColorMode, DiagramDetailLevel, DiagramOptions } from "@gituni/contracts";
import { Card } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";

export type DiagramRendererMode = "mermaid" | "cytoscape";

export interface DiagramControlsBarProps {
  readonly rendererMode: DiagramRendererMode;
  readonly onRendererMode: (m: DiagramRendererMode) => void;
  readonly options: DiagramOptions;
  readonly onOptionsChange: (patch: Partial<DiagramOptions>) => void;
  readonly searchQuery: string;
  readonly onSearchQuery: (q: string) => void;
  readonly focusHops: 0 | 1 | 2;
  readonly onFocusHops: (h: 0 | 1 | 2) => void;
  readonly diagramId: string | null;
  readonly canExport: boolean;
  readonly onExportPng: () => void;
}

function ExportButtons({ diagramId, onExportPng }: { readonly diagramId: string; readonly onExportPng: () => void }) {
  return (
    <div className="flex items-center gap-1.5 ml-auto">
      <a href={`/api/diagrams/${diagramId}/export?format=svg`} className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-primary text-on-primary shadow-sm text-label-md hover:bg-primary-container transition-colors"><Download className="w-3.5 h-3.5" aria-hidden="true" />SVG</a>
      <Button size="sm" variant="secondary" onClick={onExportPng}>PNG 2×</Button>
      <a href={`/api/diagrams/${diagramId}/export?format=mermaid`} className="inline-flex items-center h-8 px-2.5 rounded-md bg-surface-container-low text-on-surface text-label-md hover:bg-surface-container transition-colors">Mermaid</a>
      <a href={`/api/diagrams/${diagramId}/export?format=dot`} className="inline-flex items-center h-8 px-2.5 rounded-md bg-surface-container-low text-on-surface text-label-md hover:bg-surface-container transition-colors">DOT</a>
    </div>
  );
}

export function DiagramControlsBar(props: DiagramControlsBarProps) {
  const { options, onOptionsChange, diagramId, canExport } = props;
  return (
    <Card className="p-4 flex flex-wrap items-center gap-2.5">
      <div role="tablist" aria-label="Diagram renderer engine" className="inline-flex p-1 rounded-md bg-surface-container-low">
        <button
          type="button"
          role="tab"
          aria-selected={props.rendererMode === "mermaid"}
          onClick={() => props.onRendererMode("mermaid")}
          className={`px-3 py-1.5 rounded text-label-md transition-colors ${props.rendererMode === "mermaid" ? "bg-primary text-on-primary shadow-sm" : "text-on-surface-variant hover:text-on-surface"}`}
        >
          Mermaid (GitDiagram)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={props.rendererMode === "cytoscape"}
          onClick={() => props.onRendererMode("cytoscape")}
          className={`px-3 py-1.5 rounded text-label-md transition-colors ${props.rendererMode === "cytoscape" ? "bg-primary text-on-primary shadow-sm" : "text-on-surface-variant hover:text-on-surface"}`}
        >
          Interactive Graph
        </button>
      </div>
      <div className="relative min-w-[180px] flex-1">
        <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
        <input type="search" value={props.searchQuery} onChange={(e) => props.onSearchQuery(e.target.value)} placeholder="Search node (/ shortcut)…" aria-label="Search diagram nodes" className="w-full h-9 pl-9 pr-3 rounded-lg bg-surface border border-outline-variant text-body-sm focus:outline-none focus:ring-2 focus:ring-secondary/40" />
      </div>
      <select aria-label="Detail level" value={options.detailLevel ?? "folder"} onChange={(e) => onOptionsChange({ detailLevel: e.target.value as DiagramDetailLevel, expandedGroups: [] })} className="h-9 px-2.5 rounded-lg bg-surface border border-outline-variant text-body-sm">
        <option value="folder">Folder summary</option>
        <option value="file">File detail</option>
      </select>
      <select aria-label="Color mode" value={options.colorMode ?? "layer"} onChange={(e) => onOptionsChange({ colorMode: e.target.value as DiagramColorMode })} className="h-9 px-2.5 rounded-lg bg-surface border border-outline-variant text-body-sm">
        <option value="layer">Color: Layer</option>
        <option value="risk">Color: Risk</option>
        <option value="role">Color: Role</option>
      </select>
      <select aria-label="Neighborhood focus" value={props.focusHops} onChange={(e) => props.onFocusHops(Number(e.target.value) as 0 | 1 | 2)} className="h-9 px-2.5 rounded-lg bg-surface border border-outline-variant text-body-sm">
        <option value={0}>Focus: All</option>
        <option value={1}>1-hop focus</option>
        <option value={2}>2-hop focus</option>
      </select>
      <label className="inline-flex items-center gap-1.5 text-label-md text-on-surface-variant cursor-pointer"><input type="checkbox" checked={Boolean(options.showTests)} onChange={(e) => onOptionsChange({ showTests: e.target.checked })} />Tests</label>
      <label className="inline-flex items-center gap-1.5 text-label-md text-on-surface-variant cursor-pointer"><input type="checkbox" checked={Boolean(options.showTypeOnly)} onChange={(e) => onOptionsChange({ showTypeOnly: e.target.checked })} />Type-only</label>
      <label className="inline-flex items-center gap-1.5 text-label-md text-on-surface-variant cursor-pointer"><input type="checkbox" checked={Boolean(options.showExternal)} onChange={(e) => onOptionsChange({ showExternal: e.target.checked })} />External</label>
      {diagramId && canExport ? <ExportButtons diagramId={diagramId} onExportPng={props.onExportPng} /> : null}
    </Card>
  );
}
