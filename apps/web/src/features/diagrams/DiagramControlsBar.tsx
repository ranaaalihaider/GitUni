"use client";

import { useState } from "react";
import { ChevronDown, Download, Search, SlidersHorizontal } from "lucide-react";
import type { DiagramColorMode, DiagramDetailLevel, DiagramOptions, DiagramType } from "@gituni/contracts";
import type { DiagramAvailability } from "@/lib/diagrams/availability";
import { DIAGRAM_LABELS } from "@/lib/diagrams/types";

export type DiagramRendererMode = "mermaid" | "cytoscape";
export type WorkspaceDiagramChoice = DiagramType | "gitdiagram_system";

const DIAGRAM_GROUPS: ReadonlyArray<{ readonly label: string; readonly types: readonly DiagramType[] }> = [
  { label: "Structure & Routing", types: ["folder_structure", "route_structure", "component_module", "component_composition"] },
  { label: "Dependencies & Coupling", types: ["dependency", "circular_dependency", "external_packages", "type_contracts", "module_instability"] },
  { label: "Architecture & Flows", types: ["layered_architecture", "server_client_boundary", "api_data_flow", "api_request_sequence", "state_hook_flow"] },
  { label: "Code & Data Models", types: ["class", "call", "er"] },
];

export interface DiagramControlsBarProps {
  readonly snapshotId: string;
  readonly availabilities: readonly DiagramAvailability[];
  readonly activeType: WorkspaceDiagramChoice;
  readonly onSelectType: (t: WorkspaceDiagramChoice) => void;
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
  readonly onExportSvg: () => void;
  readonly onExportPng: () => void;
}

function OptionsPopover({ options, onOptionsChange, focusHops, onFocusHops }: { readonly options: DiagramOptions; readonly onOptionsChange: (p: Partial<DiagramOptions>) => void; readonly focusHops: 0 | 1 | 2; readonly onFocusHops: (h: 0 | 1 | 2) => void }) {
  return (
    <div className="absolute right-0 top-10 z-30 w-64 p-3.5 rounded-lg border border-outline-variant bg-surface-container-lowest shadow-elevated space-y-3 text-xs">
      <div className="space-y-1">
        <span className="font-mono text-[10px] uppercase text-on-surface-variant">Detail Level</span>
        <select aria-label="Detail level" value={options.detailLevel ?? "folder"} onChange={(e) => onOptionsChange({ detailLevel: e.target.value as DiagramDetailLevel, expandedGroups: [] })} className="w-full h-8 px-2 rounded border border-outline-variant bg-surface text-on-surface">
          <option value="folder">Folder summary</option><option value="file">File detail</option>
        </select>
      </div>
      <div className="space-y-1">
        <span className="font-mono text-[10px] uppercase text-on-surface-variant">Color Mode</span>
        <select aria-label="Color mode" value={options.colorMode ?? "layer"} onChange={(e) => onOptionsChange({ colorMode: e.target.value as DiagramColorMode })} className="w-full h-8 px-2 rounded border border-outline-variant bg-surface text-on-surface">
          <option value="layer">Layer</option><option value="risk">Risk</option><option value="role">Role</option>
        </select>
      </div>
      <div className="space-y-1">
        <span className="font-mono text-[10px] uppercase text-on-surface-variant">Neighborhood Focus</span>
        <select aria-label="Neighborhood focus" value={focusHops} onChange={(e) => onFocusHops(Number(e.target.value) as 0 | 1 | 2)} className="w-full h-8 px-2 rounded border border-outline-variant bg-surface text-on-surface">
          <option value={0}>All nodes</option><option value={1}>1-hop focus</option><option value={2}>2-hop focus</option>
        </select>
      </div>
      <div className="pt-2 border-t border-outline-variant flex flex-col gap-2 text-on-surface">
        <label className="inline-flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={Boolean(options.showTests)} onChange={(e) => onOptionsChange({ showTests: e.target.checked })} />Show test &amp; config files</label>
        <label className="inline-flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={Boolean(options.showTypeOnly)} onChange={(e) => onOptionsChange({ showTypeOnly: e.target.checked })} />Show type-only imports</label>
        <label className="inline-flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={Boolean(options.showExternal)} onChange={(e) => onOptionsChange({ showExternal: e.target.checked })} />Show external packages</label>
      </div>
    </div>
  );
}

function ExportMenu({ snapshotId, diagramId, onExportSvg, onExportPng, onClose }: { readonly snapshotId: string; readonly diagramId: string | null; readonly onExportSvg: () => void; readonly onExportPng: () => void; readonly onClose: () => void }) {
  const itemCls = "w-full text-left px-3 py-1.5 rounded hover:bg-surface-container text-xs font-mono text-on-surface block";
  return (
    <div className="absolute right-0 top-10 z-30 w-56 p-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest shadow-elevated space-y-0.5">
      <button type="button" onClick={() => { onExportSvg(); onClose(); }} className={itemCls}>Download SVG (Vector HD)</button>
      <button type="button" onClick={() => { onExportPng(); onClose(); }} className={itemCls}>Download PNG (4× HD)</button>
      {diagramId ? <a href={`/api/diagrams/${diagramId}/export?format=mermaid`} onClick={onClose} className={itemCls}>Download Mermaid (.mmd)</a> : null}
      {diagramId ? <a href={`/api/diagrams/${diagramId}/export?format=dot`} onClick={onClose} className={itemCls}>Download DOT (.dot)</a> : null}
      <a href={`/api/analyses/${snapshotId}/architecture-md`} onClick={onClose} className={itemCls}>Download ARCHITECTURE.md</a>
    </div>
  );
}

export function DiagramControlsBar(props: DiagramControlsBarProps) {
  const [openMenu, setOpenMenu] = useState<"options" | "export" | null>(null);
  const availMap = new Map(props.availabilities.map((a) => [a.diagramType, a.status]));

  return (
    <div className="p-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest shadow-card flex flex-wrap items-center gap-2">
      <select
        aria-label="Select architecture diagram"
        value={props.activeType}
        onChange={(e) => props.onSelectType(e.target.value as WorkspaceDiagramChoice)}
        className="h-8 px-2.5 rounded-md border border-outline-variant bg-surface font-mono text-xs font-semibold text-on-surface min-w-[260px]"
      >
        <optgroup label="System Blueprint (GitDiagram Engine)">
          <option value="gitdiagram_system">DG-00 · System Architecture (GitDiagram)</option>
        </optgroup>
        {DIAGRAM_GROUPS.map((grp) => (
          <optgroup key={grp.label} label={grp.label}>
            {grp.types.map((t) => {
              const m = DIAGRAM_LABELS[t];
              const st = availMap.get(t);
              const tag = st === "available" ? "" : st === "needs_input" ? " (Pick file)" : " (N/A)";
              return <option key={t} value={t}>{m.code} · {m.title}{tag}</option>;
            })}
          </optgroup>
        ))}
      </select>

      <div role="tablist" aria-label="Diagram renderer" className="inline-flex p-0.5 rounded-md bg-surface-container border border-outline-variant text-xs">
        <button type="button" role="tab" aria-selected={props.rendererMode === "mermaid"} onClick={() => props.onRendererMode("mermaid")} className={`px-2.5 py-1 rounded font-medium transition-colors ${props.rendererMode === "mermaid" ? "bg-primary text-on-primary shadow-sm" : "text-on-surface-variant hover:text-on-surface"}`}>Mermaid</button>
        <button type="button" role="tab" aria-selected={props.rendererMode === "cytoscape"} onClick={() => props.onRendererMode("cytoscape")} className={`px-2.5 py-1 rounded font-medium transition-colors ${props.rendererMode === "cytoscape" ? "bg-primary text-on-primary shadow-sm" : "text-on-surface-variant hover:text-on-surface"}`}>Graph</button>
      </div>

      <div className="relative flex-1 min-w-[160px]">
        <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
        <input type="search" value={props.searchQuery} onChange={(e) => props.onSearchQuery(e.target.value)} placeholder="Search node…" aria-label="Search diagram nodes" className="w-full h-8 pl-8 pr-2.5 rounded-md bg-surface border border-outline-variant text-xs text-on-surface" />
      </div>

      <div className="relative">
        <button type="button" onClick={() => setOpenMenu((m) => (m === "options" ? null : "options"))} className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-outline-variant bg-surface text-xs font-medium text-on-surface hover:border-primary/50">
          <SlidersHorizontal className="w-3.5 h-3.5 text-on-surface-variant" aria-hidden="true" />Options<ChevronDown className="w-3 h-3 text-on-surface-variant" aria-hidden="true" />
        </button>
        {openMenu === "options" ? <OptionsPopover options={props.options} onOptionsChange={props.onOptionsChange} focusHops={props.focusHops} onFocusHops={props.onFocusHops} /> : null}
      </div>

      {props.canExport ? (
        <div className="relative">
          <button type="button" onClick={() => setOpenMenu((m) => (m === "export" ? null : "export"))} className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-primary text-on-primary text-xs font-semibold shadow-btn-primary hover:brightness-105">
            <Download className="w-3.5 h-3.5" aria-hidden="true" />Export<ChevronDown className="w-3 h-3" aria-hidden="true" />
          </button>
          {openMenu === "export" ? <ExportMenu snapshotId={props.snapshotId} diagramId={props.diagramId} onExportSvg={props.onExportSvg} onExportPng={props.onExportPng} onClose={() => setOpenMenu(null)} /> : null}
        </div>
      ) : null}
    </div>
  );
}
