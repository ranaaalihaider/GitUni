"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import type { GitDiagramEdgeMeta } from "@/lib/diagrams/gitdiagram-engine";
import { Alert, Badge, Card } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import { buildStandaloneSvgString, computeExactSvgFit, exportSvgElementToHdPngBlob } from "./export-hd";
import { bindGitDiagramEdgeClicks, type DiagramToolMode, type HoveredEdgeInfo } from "./mermaid-edge-clicks";
import { DiagramCanvasToolbar, HoveredFlowBanner, useEscapeToExitPreview } from "./DiagramCanvasToolbar";

export interface GitDiagramCanvasHandle {
  readonly exportSvgString: () => string | null;
  readonly exportPngBlob: () => Promise<Blob | null>;
}

export interface GitDiagramCanvasProps {
  readonly snapshotId: string;
  readonly diagramToken?: string;
  readonly compareSnapshotId?: string | null;
  readonly onOpenFile: (path: string) => void;
  readonly onSelectEdge?: (edge: GitDiagramEdgeMeta) => void;
}

interface GitDiagramPayload {
  readonly mermaidCode: string;
  readonly explanation: string;
  readonly nodePaths: Readonly<Record<string, string>>;
  readonly edgeEvidence?: readonly GitDiagramEdgeMeta[];
  readonly model: string;
  readonly cached?: boolean;
}

let mermaidReady = false;

async function renderRawMermaid(code: string, renderId: string): Promise<string> {
  const mermaid = (await import("mermaid")).default;
  if (!mermaidReady) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "base",
      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
      flowchart: { htmlLabels: true, curve: "basis", padding: 14, nodeSpacing: 44, rankSpacing: 52, useMaxWidth: false },
    });
    mermaidReady = true;
  }
  const { svg } = await mermaid.render(renderId, code);
  return svg;
}

function bindGitDiagramNodeClicks(opts: {
  readonly host: HTMLDivElement;
  readonly nodePaths: Readonly<Record<string, string>>;
  readonly toolModeRef: { readonly current: DiagramToolMode };
  readonly onOpenFile: (path: string) => void;
}): void {
  const { host, nodePaths, toolModeRef, onOpenFile } = opts;
  const keys = Object.keys(nodePaths);
  if (keys.length === 0) return;
  host.querySelectorAll<SVGGElement>("g.node").forEach((el) => {
    const rawId = el.getAttribute("id") ?? "";
    const match = keys.find((k) => rawId === k || rawId.includes(`-${k}-`) || rawId.startsWith(`flowchart-${k}-`));
    if (!match) return;
    const filePath = nodePaths[match]!;
    el.style.cursor = "pointer";
    el.addEventListener("click", (evt) => {
      if (toolModeRef.current !== "select") return;
      evt.stopPropagation();
      onOpenFile(filePath);
    });
  });
}

function useGitDiagramData(snapshotId: string, compareSnapshotId?: string | null, diagramToken?: string) {
  const [data, setData] = useState<GitDiagramPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (regenerate: boolean) => {
    if (regenerate) setRegenerating(true);
    else setLoading(true);
    setError(null);
    try {
      const qs = compareSnapshotId ? `?compareId=${encodeURIComponent(compareSnapshotId)}` : "";
      const res = await fetch(
        `/api/analyses/${snapshotId}/gitdiagram${qs}`,
        regenerate || diagramToken ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ regenerate, diagramToken, compareId: compareSnapshotId ?? null }) } : undefined,
      );
      const body = (await res.json().catch(() => ({}))) as GitDiagramPayload & { message?: string };
      if (!res.ok || !body.mermaidCode) setError(body.message ?? "Could not generate System Architecture diagram.");
      else setData(body);
    } catch {
      setError("Network error while loading System Architecture diagram.");
    } finally {
      setLoading(false);
      setRegenerating(false);
    }
  }, [snapshotId, compareSnapshotId, diagramToken]);

  useEffect(() => { void load(false); }, [load]);
  return { data, loading, regenerating, error, regenerate: () => { void load(true); } };
}

function GitDiagramHeader(props: { readonly data: GitDiagramPayload; readonly regenerating: boolean; readonly onRegenerate: () => void }) {
  return (
    <div className="p-3.5 rounded-lg border border-outline-variant bg-surface-container-lowest flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1 min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="secondary"><Sparkles className="w-3 h-3" aria-hidden="true" />System Architecture (GitDiagram Layout)</Badge>
          <Badge tone="neutral" mono>{props.data.model}</Badge>
          {props.data.cached ? <Badge tone="success">Saved</Badge> : null}
        </div>
        <p className="text-body-sm text-on-surface-variant">{props.data.explanation}</p>
      </div>
      <Button size="sm" variant="outline" disabled={props.regenerating} onClick={props.onRegenerate}>
        <RefreshCw className={`w-3.5 h-3.5 ${props.regenerating ? "animate-spin" : ""}`} aria-hidden="true" />
        {props.regenerating ? "Regenerating…" : "Regenerate"}
      </Button>
    </div>
  );
}

function useGitDiagramViewport(opts: {
  readonly svgMarkup: string;
  readonly nodePaths?: Readonly<Record<string, string>>;
  readonly edgeEvidence?: readonly GitDiagramEdgeMeta[];
  readonly toolMode: DiagramToolMode;
  readonly isPreview: boolean;
  readonly onOpenFile: (path: string) => void;
  readonly onSelectEdge?: (edge: GitDiagramEdgeMeta) => void;
  readonly onHoverEdge: (info: HoveredEdgeInfo | null) => void;
}) {
  const { svgMarkup, nodePaths, edgeEvidence, toolMode, isPreview, onOpenFile, onSelectEdge, onHoverEdge } = opts;
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef({ x: 0, y: 0, px: 0, py: 0 });
  const toolModeRef = useRef<DiagramToolMode>(toolMode);
  toolModeRef.current = toolMode;

  const fitCenter = useCallback(() => {
    const fit = computeExactSvgFit(viewportRef.current, hostRef.current?.querySelector("svg") ?? null);
    setZoom(fit.zoom);
    setPan(fit.pan);
  }, []);

  useEffect(() => {
    if (!svgMarkup || !hostRef.current) return;
    bindGitDiagramNodeClicks({ host: hostRef.current, nodePaths: nodePaths ?? {}, toolModeRef, onOpenFile });
    if (edgeEvidence?.length && onSelectEdge) {
      bindGitDiagramEdgeClicks({ host: hostRef.current, edgeEvidence, toolModeRef, onSelectEdge, onHoverEdge });
    }
    const raf = window.requestAnimationFrame(() => fitCenter());
    return () => window.cancelAnimationFrame(raf);
  }, [svgMarkup, nodePaths, edgeEvidence, isPreview, onOpenFile, onSelectEdge, onHoverEdge, fitCenter]);

  const handlers = {
    onWheel: (e: React.WheelEvent<HTMLDivElement>) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom((z) => Math.max(0.04, Math.min(3.5, Number((z * (e.deltaY < 0 ? 1.1 : 0.9)).toFixed(3))))); } },
    onMouseDown: (e: React.MouseEvent<HTMLDivElement>) => {
      if (toolMode !== "pan" && e.button !== 1) return;
      e.preventDefault();
      setDragging(true);
      dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    },
    onMouseMove: (e: React.MouseEvent<HTMLDivElement>) => { if (dragging) setPan({ x: dragRef.current.px + (e.clientX - dragRef.current.x), y: dragRef.current.py + (e.clientY - dragRef.current.y) }); },
    onMouseUp: () => setDragging(false),
    onMouseLeave: () => setDragging(false),
  };

  return { viewportRef, hostRef, zoom, pan, dragging, handlers, fitCenter, zoomIn: () => setZoom((z) => Math.min(3.5, Number((z * 1.2).toFixed(3)))), zoomOut: () => setZoom((z) => Math.max(0.04, Number((z * 0.82).toFixed(3)))) };
}

function useRenderedGitSvg(mermaidCode: string | undefined) {
  const [svgMarkup, setSvgMarkup] = useState("");
  const [renderErr, setRenderErr] = useState<string | null>(null);
  useEffect(() => {
    if (!mermaidCode) return;
    let alive = true;
    setRenderErr(null);
    renderRawMermaid(mermaidCode, `gitdiag_${Date.now()}_${Math.floor(Math.random() * 99999)}`)
      .then((svg) => { if (alive) setSvgMarkup(svg); })
      .catch((e) => { if (alive) setRenderErr(e instanceof Error ? e.message : "Mermaid render error"); });
    return () => { alive = false; };
  }, [mermaidCode]);
  return { svgMarkup, renderErr };
}

export const GitDiagramCanvas = forwardRef<GitDiagramCanvasHandle, GitDiagramCanvasProps>(function GitDiagramCanvas({ snapshotId, compareSnapshotId, diagramToken, onOpenFile, onSelectEdge }, ref) {
  const { data, loading, regenerating, error, regenerate } = useGitDiagramData(snapshotId, compareSnapshotId, diagramToken);
  const { svgMarkup, renderErr } = useRenderedGitSvg(data?.mermaidCode);
  const [toolMode, setToolMode] = useState<DiagramToolMode>("select");
  const [isPreview, setIsPreview] = useState(false);
  const [hoveredEdge, setHoveredEdge] = useState<HoveredEdgeInfo | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);
  const vp = useGitDiagramViewport({ svgMarkup, nodePaths: data?.nodePaths, edgeEvidence: data?.edgeEvidence, toolMode, isPreview, onOpenFile, onSelectEdge, onHoverEdge: setHoveredEdge });
  useEscapeToExitPreview(isPreview, () => setIsPreview(false));

  useImperativeHandle(ref, () => ({
    exportSvgString: () => { const s = vp.hostRef.current?.querySelector("svg"); return s ? buildStandaloneSvgString(s) : (svgMarkup || null); },
    exportPngBlob: async () => { const s = vp.hostRef.current?.querySelector("svg"); return s ? exportSvgElementToHdPngBlob(s) : null; },
  }), [svgMarkup, vp.hostRef]);

  if (loading) return <Card className="p-10 text-center text-on-surface-variant">Building local static AST System Architecture diagram…</Card>;
  if (error || !data) return <Alert tone="error">{error ?? "Diagram unavailable."}</Alert>;

  const cursorClass = toolMode === "pan" ? (vp.dragging ? "cursor-grabbing gituni-pan-mode" : "cursor-grab gituni-pan-mode") : "cursor-default";

  return (
    <div className="space-y-3">
      <GitDiagramHeader data={data} regenerating={regenerating} onRegenerate={regenerate} />
      {renderErr ? <Alert tone="error">Mermaid render error: {renderErr}</Alert> : null}
      <div
        ref={vp.viewportRef}
        {...vp.handlers}
        className={`${isPreview ? "fixed inset-0 z-50 rounded-none h-screen w-screen" : "relative rounded-xl h-[640px]"} border border-outline-variant bg-surface-container-lowest bg-[radial-gradient(#D0D7DE_1px,transparent_1px)] [background-size:20px_20px] shadow-card overflow-hidden select-none ${cursorClass}`}
      >
        <div className="absolute top-3.5 left-3.5 z-20 hidden lg:inline-block px-2.5 py-1 rounded-full bg-surface-container-lowest/90 border border-outline-variant/80 text-label-sm text-on-surface-variant">
          {toolMode === "select" ? "Arrow mode · Hover line to trace red flow · Click box or line for source code" : "Hand mode · Drag to pan · Ctrl+Scroll to zoom"}
        </div>
        <DiagramCanvasToolbar toolMode={toolMode} onToolMode={(m) => { setToolMode(m); if (m === "pan") setHoveredEdge(null); }} zoom={vp.zoom} onZoomIn={vp.zoomIn} onZoomOut={vp.zoomOut} onFit={vp.fitCenter} isPreview={isPreview} onTogglePreview={() => setIsPreview((v) => !v)} showCode={showCode} onToggleCode={() => setShowCode((v) => !v)} copied={copied} onCopy={() => { void navigator.clipboard.writeText(data.mermaidCode); setCopied(true); setTimeout(() => setCopied(false), 1800); }} />
        <div className="w-full h-full flex items-center justify-center overflow-hidden">
          <div ref={vp.hostRef} style={{ transform: `translate(${vp.pan.x}px, ${vp.pan.y}px) scale(${vp.zoom})`, transformOrigin: "center center" }} className="transition-transform duration-100 shrink-0" dangerouslySetInnerHTML={{ __html: svgMarkup }} />
        </div>
        <HoveredFlowBanner hovered={hoveredEdge} />
      </div>
      {showCode ? <pre className="p-4 rounded-xl bg-inverse-surface text-inverse-on-surface font-mono text-mono-sm overflow-x-auto max-h-80 shadow-card">{data.mermaidCode}</pre> : null}
    </div>
  );
});
