"use client";

import { useEffect } from "react";
import { ArrowRight, Check, Code2, Copy, Expand, Hand, Maximize2, Minimize2, MousePointer2, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { DiagramToolMode, HoveredEdgeInfo } from "./mermaid-edge-clicks";

export function useEscapeToExitPreview(isPreview: boolean, onExit: () => void): void {
  useEffect(() => {
    if (!isPreview) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onExit(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isPreview, onExit]);
}

function ToolModeToggle({ toolMode, onToolMode }: { readonly toolMode: DiagramToolMode; readonly onToolMode: (m: DiagramToolMode) => void }) {
  const btnCls = (active: boolean) =>
    `inline-flex items-center gap-1 px-2 py-1 rounded-md text-label-sm font-medium transition-colors ${
      active ? "bg-primary text-on-primary shadow-sm" : "text-on-surface-variant hover:text-on-surface"
    }`;
  return (
    <div className="flex items-center rounded-lg bg-surface p-0.5 border border-outline-variant/70" role="group" aria-label="Canvas interaction tool">
      <button type="button" title="Arrow tool — hover lines for directional flow & click for source code" aria-pressed={toolMode === "select"} onClick={() => onToolMode("select")} className={btnCls(toolMode === "select")}>
        <MousePointer2 className="w-3.5 h-3.5" aria-hidden="true" /><span className="hidden sm:inline">Arrow</span>
      </button>
      <button type="button" title="Hand tool — drag to pan diagram in any direction" aria-pressed={toolMode === "pan"} onClick={() => onToolMode("pan")} className={btnCls(toolMode === "pan")}>
        <Hand className="w-3.5 h-3.5" aria-hidden="true" /><span className="hidden sm:inline">Hand</span>
      </button>
    </div>
  );
}

export interface DiagramCanvasToolbarProps {
  readonly toolMode: DiagramToolMode;
  readonly onToolMode: (mode: DiagramToolMode) => void;
  readonly zoom?: number;
  readonly onZoomOut: () => void;
  readonly onZoomIn: () => void;
  readonly onFit: () => void;
  readonly isPreview: boolean;
  readonly onTogglePreview: () => void;
  readonly showCode?: boolean;
  readonly onToggleCode?: () => void;
  readonly copied?: boolean;
  readonly onCopy?: () => void;
}

export function DiagramCanvasToolbar(props: DiagramCanvasToolbarProps) {
  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      className="absolute top-3.5 right-3.5 z-20 flex flex-wrap items-center gap-1 bg-surface-container-lowest/95 backdrop-blur-md border border-outline-variant/85 rounded-xl p-1 shadow-card"
    >
      <ToolModeToggle toolMode={props.toolMode} onToolMode={props.onToolMode} />
      <span className="w-px h-5 bg-outline-variant/70 mx-0.5" aria-hidden="true" />
      <Button size="sm" variant="ghost" aria-label="Zoom out" onClick={props.onZoomOut}><ZoomOut className="w-4 h-4" /></Button>
      {typeof props.zoom === "number" ? (
        <span className="font-mono text-label-sm text-on-surface-variant px-1 tabular-nums">{Math.round(props.zoom * 100)}%</span>
      ) : null}
      <Button size="sm" variant="ghost" aria-label="Zoom in" onClick={props.onZoomIn}><ZoomIn className="w-4 h-4" /></Button>
      <Button size="sm" variant="ghost" aria-label="Auto fit and center diagram" title="Auto fit & center" onClick={props.onFit}>
        <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />Fit
      </Button>

      <span className="w-px h-5 bg-outline-variant/70 mx-0.5" aria-hidden="true" />
      <Button
        size="sm"
        variant={props.isPreview ? "primary" : "secondary"}
        aria-label={props.isPreview ? "Exit full-screen preview" : "Open full-screen preview"}
        title={props.isPreview ? "Exit full-screen preview (Esc)" : "Full-screen interactive preview"}
        onClick={props.onTogglePreview}
      >
        {props.isPreview ? <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" /> : <Expand className="w-3.5 h-3.5" aria-hidden="true" />}
        {props.isPreview ? "Exit Preview" : "Preview"}
      </Button>

      {props.onToggleCode ? (
        <>
          <span className="w-px h-5 bg-outline-variant/70 mx-0.5" aria-hidden="true" />
          <Button size="sm" variant={props.showCode ? "secondary" : "ghost"} onClick={props.onToggleCode}>
            <Code2 className="w-3.5 h-3.5" aria-hidden="true" />Code
          </Button>
        </>
      ) : null}
      {props.onCopy ? (
        <Button size="sm" variant="ghost" onClick={props.onCopy}>
          {props.copied ? <Check className="w-3.5 h-3.5 text-primary" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
          {props.copied ? "Copied" : "Copy"}
        </Button>
      ) : null}
    </div>
  );
}

export function HoveredFlowBanner({ hovered }: { readonly hovered: HoveredEdgeInfo | null }) {
  if (!hovered) return null;
  return (
    <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-20 max-w-[95%] px-4 py-2.5 rounded-full bg-inverse-surface/95 text-inverse-on-surface border border-error/60 shadow-xl flex flex-wrap items-center justify-center gap-2 text-label-sm">
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 font-semibold text-[11px] shrink-0">
        <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />FROM
      </span>
      <span className="font-mono truncate max-w-[200px] sm:max-w-[260px] text-inverse-on-surface">{hovered.source}</span>
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-error/25 text-red-200 font-mono text-[11px] shrink-0">
        {hovered.label ?? hovered.kind}
        <ArrowRight className="w-3.5 h-3.5 text-red-400" aria-hidden="true" />
      </span>
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-500/25 text-red-300 border border-red-400/45 font-semibold text-[11px] shrink-0">
        <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse" aria-hidden="true" />TO
      </span>
      <span className="font-mono truncate max-w-[200px] sm:max-w-[260px] text-inverse-on-surface">{hovered.target}</span>
      <span className="hidden lg:inline text-inverse-on-surface/70 pl-1.5 border-l border-inverse-on-surface/20 shrink-0">
        Click for source code
      </span>
    </div>
  );
}
