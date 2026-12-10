"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Check, Code2, Copy, Maximize2, RefreshCw, Sparkles, ZoomIn, ZoomOut } from "lucide-react";
import { Alert, Badge, Card } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import { buildStandaloneSvgString, exportSvgElementToHdPngBlob, measureSvgBounds } from "./export-hd";

export interface GitDiagramCanvasHandle {
  readonly exportSvgString: () => string | null;
  readonly exportPngBlob: () => Promise<Blob | null>;
}

export interface GitDiagramCanvasProps {
  readonly snapshotId: string;
  readonly onOpenFile: (path: string) => void;
}

interface GitDiagramPayload {
  readonly mermaidCode: string;
  readonly explanation: string;
  readonly nodePaths: Readonly<Record<string, string>>;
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

function bindGitDiagramNodeClicks(
  host: HTMLDivElement,
  nodePaths: Readonly<Record<string, string>>,
  onOpenFile: (path: string) => void
): void {
  const keys = Object.keys(nodePaths);
  if (keys.length === 0) return;
  host.querySelectorAll<SVGGElement>("g.node").forEach((el) => {
    const rawId = el.getAttribute("id") ?? "";
    const match = keys.find((k) => rawId === k || rawId.includes(`-${k}-`) || rawId.startsWith(`flowchart-${k}-`));
    if (!match) return;
    const filePath = nodePaths[match]!;
    el.style.cursor = "pointer";
    el.addEventListener("click", (evt) => {
      evt.stopPropagation();
      onOpenFile(filePath);
    });
  });
}

function useGitDiagramData(snapshotId: string) {
  const [data, setData] = useState<GitDiagramPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (regenerate: boolean) => {
    if (regenerate) setRegenerating(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/analyses/${snapshotId}/gitdiagram`, regenerate ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ regenerate: true }) } : undefined);
      const body = (await res.json().catch(() => ({}))) as GitDiagramPayload & { message?: string };
      if (!res.ok || !body.mermaidCode) setError(body.message ?? "Could not generate GitDiagram architecture.");
      else setData(body);
    } catch {
      setError("Network error while loading GitDiagram architecture.");
    } finally {
      setLoading(false);
      setRegenerating(false);
    }
  }, [snapshotId]);

  useEffect(() => { void load(false); }, [load]);
  return { data, loading, regenerating, error, regenerate: () => { void load(true); } };
}

function GitDiagramHeader(props: { readonly data: GitDiagramPayload; readonly regenerating: boolean; readonly onRegenerate: () => void }) {
  return (
    <div className="p-3.5 rounded-lg border border-outline-variant bg-surface-container-lowest flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1 min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="secondary"><Sparkles className="w-3 h-3" aria-hidden="true" />GitDiagram System Architecture</Badge>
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

function GitDiagramToolbar(props: {
  readonly zoom: number;
  readonly showCode: boolean;
  readonly copied: boolean;
  readonly onZoomOut: () => void;
  readonly onZoomIn: () => void;
  readonly onFit: () => void;
  readonly onToggleCode: () => void;
  readonly onCopy: () => void;
}) {
  return (
    <div className="absolute top-3.5 right-3.5 z-10 flex items-center gap-1 bg-surface-container-lowest/95 backdrop-blur-md border border-outline-variant/80 rounded-xl p-1 shadow-card">
      <Button size="sm" variant="ghost" aria-label="Zoom out" onClick={props.onZoomOut}><ZoomOut className="w-4 h-4" /></Button>
      <span className="font-mono text-label-sm text-on-surface-variant px-1.5 tabular-nums">{Math.round(props.zoom * 100)}%</span>
      <Button size="sm" variant="ghost" aria-label="Zoom in" onClick={props.onZoomIn}><ZoomIn className="w-4 h-4" /></Button>
      <Button size="sm" variant="ghost" aria-label="Auto fit diagram" onClick={props.onFit}><Maximize2 className="w-3.5 h-3.5" />Fit</Button>
      <span className="w-px h-5 bg-outline-variant/70 mx-0.5" />
      <Button size="sm" variant={props.showCode ? "secondary" : "ghost"} onClick={props.onToggleCode}><Code2 className="w-3.5 h-3.5" />Code</Button>
      <Button size="sm" variant="ghost" onClick={props.onCopy}>
        {props.copied ? <Check className="w-3.5 h-3.5 text-primary" /> : <Copy className="w-3.5 h-3.5" />}{props.copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

function useGitDiagramViewport(svgMarkup: string, nodePaths: Readonly<Record<string, string>> | undefined, onOpenFile: (path: string) => void) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef({ x: 0, y: 0, px: 0, py: 0 });

  const fitCenter = useCallback(() => {
    const vp = viewportRef.current;
    const svg = hostRef.current?.querySelector("svg");
    if (!vp || !svg) { setZoom(1); setPan({ x: 0, y: 0 }); return; }
    const b = measureSvgBounds(svg);
    setZoom(Number(Math.max(0.18, Math.min(1.15, Math.min((vp.clientWidth - 64) / b.width, (vp.clientHeight - 96) / b.height))).toFixed(2)));
    setPan({ x: 0, y: 12 });
  }, []);

  useEffect(() => {
    if (!svgMarkup || !hostRef.current) return;
    bindGitDiagramNodeClicks(hostRef.current, nodePaths ?? {}, onOpenFile);
    const raf = window.requestAnimationFrame(() => fitCenter());
    return () => window.cancelAnimationFrame(raf);
  }, [svgMarkup, nodePaths, onOpenFile, fitCenter]);

  const handlers = {
    onWheel: (e: React.WheelEvent<HTMLDivElement>) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom((z) => Math.max(0.15, Math.min(3, Number((z * (e.deltaY < 0 ? 1.1 : 0.9)).toFixed(2))))); } },
    onMouseDown: (e: React.MouseEvent<HTMLDivElement>) => { setDragging(true); dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y }; },
    onMouseMove: (e: React.MouseEvent<HTMLDivElement>) => { if (dragging) setPan({ x: dragRef.current.px + (e.clientX - dragRef.current.x), y: dragRef.current.py + (e.clientY - dragRef.current.y) }); },
    onMouseUp: () => setDragging(false),
    onMouseLeave: () => setDragging(false),
  };

  return { viewportRef, hostRef, zoom, pan, dragging, handlers, fitCenter, zoomIn: () => setZoom((z) => Math.min(3, Number((z * 1.2).toFixed(2)))), zoomOut: () => setZoom((z) => Math.max(0.15, Number((z * 0.82).toFixed(2)))) };
}

export const GitDiagramCanvas = forwardRef<GitDiagramCanvasHandle, GitDiagramCanvasProps>(function GitDiagramCanvas({ snapshotId, onOpenFile }, ref) {
  const { data, loading, regenerating, error, regenerate } = useGitDiagramData(snapshotId);
  const [svgMarkup, setSvgMarkup] = useState("");
  const [renderErr, setRenderErr] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);
  const vp = useGitDiagramViewport(svgMarkup, data?.nodePaths, onOpenFile);

  useEffect(() => {
    if (!data?.mermaidCode) return;
    let alive = true;
    setRenderErr(null);
    renderRawMermaid(data.mermaidCode, `gituni_gd_${Date.now()}`)
      .then((svg) => { if (alive) setSvgMarkup(svg); })
      .catch((e) => { if (alive) setRenderErr(e instanceof Error ? e.message : "Mermaid render failed."); });
    return () => { alive = false; };
  }, [data?.mermaidCode]);

  useImperativeHandle(ref, () => ({
    exportSvgString: () => { const s = vp.hostRef.current?.querySelector("svg"); return s ? buildStandaloneSvgString(s) : (svgMarkup || null); },
    exportPngBlob: async () => { const s = vp.hostRef.current?.querySelector("svg"); return s ? exportSvgElementToHdPngBlob(s) : null; },
  }), [svgMarkup, vp.hostRef]);

  if (loading) return <Card className="p-10 text-center text-on-surface-variant font-mono text-sm">Synthesizing GitDiagram System Architecture…</Card>;
  if (error) return <Alert tone="error">{error}</Alert>;
  if (!data) return null;

  return (
    <div className="space-y-3">
      <GitDiagramHeader data={data} regenerating={regenerating} onRegenerate={regenerate} />
      {renderErr ? <Alert tone="warning">Mermaid render note: {renderErr} — click Regenerate to synthesize a fresh layout.</Alert> : null}
      <div ref={vp.viewportRef} {...vp.handlers} className={`relative rounded-xl border border-outline-variant bg-surface-container-lowest bg-[radial-gradient(#D0D7DE_1px,transparent_1px)] [background-size:20px_20px] shadow-card overflow-hidden h-[620px] select-none ${vp.dragging ? "cursor-grabbing" : "cursor-grab"}`}>
        <div className="absolute top-3.5 left-3.5 z-10 hidden sm:inline-block px-2.5 py-1 rounded-full bg-surface-container-lowest/90 border border-outline-variant/80 text-label-sm text-on-surface-variant">
          Drag to pan · Ctrl+Scroll to zoom · Click box to inspect source code
        </div>
        <GitDiagramToolbar zoom={vp.zoom} showCode={showCode} copied={copied} onZoomOut={vp.zoomOut} onZoomIn={vp.zoomIn} onFit={vp.fitCenter} onToggleCode={() => setShowCode((v) => !v)} onCopy={() => { void navigator.clipboard.writeText(data.mermaidCode); setCopied(true); setTimeout(() => setCopied(false), 1800); }} />
        <div className="w-full h-full flex items-center justify-center overflow-hidden">
          <div ref={vp.hostRef} style={{ transform: `translate(${vp.pan.x}px, ${vp.pan.y}px) scale(${vp.zoom})`, transformOrigin: "center center" }} className="transition-transform duration-100 shrink-0" dangerouslySetInnerHTML={{ __html: svgMarkup }} />
        </div>
      </div>
      {showCode ? <pre className="p-4 rounded-xl border border-outline-variant bg-surface font-mono text-xs overflow-x-auto max-h-72">{data.mermaidCode}</pre> : null}
    </div>
  );
});
