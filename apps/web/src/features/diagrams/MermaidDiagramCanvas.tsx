"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Check, Code2, Copy, Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import type { DiagramDefinitionV1 } from "@gituni/contracts";
import { Alert, Badge } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import { compileGitDiagramMermaid } from "@/lib/diagrams/mermaid-dsl";

export interface MermaidCanvasHandle {
  readonly exportSvgString: () => string | null;
  readonly exportPngDataUrl: () => Promise<string | null>;
}

export interface MermaidDiagramCanvasProps {
  readonly definition: DiagramDefinitionV1;
  readonly onSelectNode: (nodeId: string, sourceIds: readonly string[]) => void;
}

let mermaidInitialized = false;

async function renderMermaidSvg(code: string, renderId: string): Promise<string> {
  const mermaid = (await import("mermaid")).default;
  if (!mermaidInitialized) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "base",
      fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
      flowchart: { htmlLabels: true, curve: "basis", padding: 14, nodeSpacing: 42, rankSpacing: 52, useMaxWidth: false },
      class: { useMaxWidth: false },
      er: { useMaxWidth: false },
      themeVariables: {
        primaryColor: "#DBEAFE",
        primaryBorderColor: "#2563EB",
        primaryTextColor: "#1F2328",
        lineColor: "#59636E",
        secondaryColor: "#DCFCE7",
        tertiaryColor: "#F6F8FA",
        clusterBkg: "#F8FAFC",
        clusterBorder: "#CBD5E1",
      },
    });
    mermaidInitialized = true;
  }
  const { svg } = await mermaid.render(renderId, code);
  return svg;
}

async function svgElementToPngDataUrl(svgEl: SVGSVGElement): Promise<string | null> {
  const rect = svgEl.getBoundingClientRect();
  const w = Math.max(800, Math.min(4096, Math.round(rect.width * 2)));
  const h = Math.max(500, Math.min(4096, Math.round(rect.height * 2)));
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const serialized = new XMLSerializer().serializeToString(clone);
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) { resolve(null); return; }
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function bindNodeClicks(
  host: HTMLDivElement,
  idMap: Readonly<Record<string, string>>,
  definition: DiagramDefinitionV1,
  onSelectNode: (nodeId: string, sourceIds: readonly string[]) => void
): void {
  const defNodeMap = new Map(definition.nodes.map((n) => [n.id, n]));
  const clickable = host.querySelectorAll<SVGGElement>("g.node, g.classGroup, g[id^='classId-'], g[id^='entity-']");
  clickable.forEach((el) => {
    const rawId = el.getAttribute("id") ?? "";
    const matchedKey = Object.keys(idMap).find(
      (k) => rawId === k || rawId.includes(`-${k}-`) || rawId.startsWith(`flowchart-${k}-`) || rawId.startsWith(`classId-${k}-`) || rawId.startsWith(`entity-${k}-`)
    );
    if (!matchedKey) return;
    const diagramNode = defNodeMap.get(idMap[matchedKey]!);
    if (!diagramNode) return;
    el.style.cursor = "pointer";
    el.addEventListener("click", (evt) => {
      evt.stopPropagation();
      onSelectNode(diagramNode.id, diagramNode.source_ids);
    });
  });
}

function MermaidToolbar(props: {
  readonly zoom: number;
  readonly showCode: boolean;
  readonly copied: boolean;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onFitCenter: () => void;
  readonly onToggleCode: () => void;
  readonly onCopy: () => void;
}) {
  return (
    <div className="absolute top-3.5 right-3.5 z-10 flex items-center gap-1 bg-surface-container-lowest/95 backdrop-blur-md border border-outline-variant/80 rounded-xl p-1 shadow-card">
      <Button size="sm" variant="ghost" aria-label="Zoom out" onClick={props.onZoomOut}><ZoomOut className="w-4 h-4" /></Button>
      <span className="font-mono text-label-sm text-on-surface-variant px-1.5 tabular-nums">{Math.round(props.zoom * 100)}%</span>
      <Button size="sm" variant="ghost" aria-label="Zoom in" onClick={props.onZoomIn}><ZoomIn className="w-4 h-4" /></Button>
      <Button size="sm" variant="ghost" aria-label="Auto fit and center diagram" title="Auto fit & center diagram" onClick={props.onFitCenter}>
        <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />Fit
      </Button>
      <span className="w-px h-5 bg-outline-variant/70 mx-0.5" aria-hidden="true" />
      <Button size="sm" variant={props.showCode ? "secondary" : "ghost"} onClick={props.onToggleCode}>
        <Code2 className="w-3.5 h-3.5" aria-hidden="true" />Code
      </Button>
      <Button size="sm" variant="ghost" onClick={props.onCopy}>
        {props.copied ? <Check className="w-3.5 h-3.5 text-primary" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
        {props.copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

function useMermaidRender(
  code: string,
  idMap: Readonly<Record<string, string>>,
  definition: DiagramDefinitionV1,
  onSelectNode: (nodeId: string, sourceIds: readonly string[]) => void
) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [svgMarkup, setSvgMarkup] = useState("");
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setRenderError(null);
    const renderId = `gituni_mmd_${Date.now()}_${Math.floor(Math.random() * 100_000)}`;
    renderMermaidSvg(code, renderId)
      .then((svg) => { if (alive) setSvgMarkup(svg); })
      .catch((err) => { if (alive) setRenderError(err instanceof Error ? err.message : "Mermaid rendering failed."); });
    return () => { alive = false; };
  }, [code]);

  useEffect(() => {
    if (hostRef.current && svgMarkup) bindNodeClicks(hostRef.current, idMap, definition, onSelectNode);
  }, [svgMarkup, idMap, definition, onSelectNode]);

  return { hostRef, svgMarkup, renderError };
}

function measureSvgNaturalSize(svgEl: SVGSVGElement): { readonly w: number; readonly h: number } {
  const vb = svgEl.viewBox?.baseVal;
  if (vb && vb.width > 0 && vb.height > 0) return { w: vb.width, h: vb.height };
  const wAttr = Number.parseFloat(svgEl.getAttribute("width") ?? "");
  const hAttr = Number.parseFloat(svgEl.getAttribute("height") ?? "");
  if (Number.isFinite(wAttr) && wAttr > 0 && Number.isFinite(hAttr) && hAttr > 0) return { w: wAttr, h: hAttr };
  const rect = svgEl.getBoundingClientRect();
  return { w: Math.max(1, rect.width), h: Math.max(1, rect.height) };
}

function usePanZoom(
  viewportRef: React.RefObject<HTMLDivElement | null>,
  hostRef: React.RefObject<HTMLDivElement | null>,
  svgMarkup: string,
) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  const fitCenter = () => {
    const vp = viewportRef.current;
    const svgEl = hostRef.current?.querySelector("svg");
    if (!vp || !svgEl) { setZoom(1); setPan({ x: 0, y: 0 }); return; }
    const { w, h } = measureSvgNaturalSize(svgEl);
    const availW = Math.max(200, vp.clientWidth - 64);
    const availH = Math.max(200, vp.clientHeight - 96);
    const scale = Math.max(0.15, Math.min(1.15, Math.min(availW / w, availH / h)));
    setZoom(Number(scale.toFixed(2)));
    setPan({ x: 0, y: 12 });
  };

  useEffect(() => {
    if (!svgMarkup) return;
    const raf = window.requestAnimationFrame(() => { fitCenter(); });
    return () => window.cancelAnimationFrame(raf);
  }, [svgMarkup]);

  const handlers = {
    onWheel: (e: React.WheelEvent<HTMLDivElement>) => {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom((z) => Math.max(0.15, Math.min(3, Number((z * (e.deltaY < 0 ? 1.1 : 0.9)).toFixed(2))))); }
    },
    onMouseDown: (e: React.MouseEvent<HTMLDivElement>) => { setDragging(true); dragOrigin.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y }; },
    onMouseMove: (e: React.MouseEvent<HTMLDivElement>) => { if (dragging) setPan({ x: dragOrigin.current.panX + (e.clientX - dragOrigin.current.x), y: dragOrigin.current.panY + (e.clientY - dragOrigin.current.y) }); },
    onMouseUp: () => setDragging(false),
    onMouseLeave: () => setDragging(false),
  };

  return { zoom, pan, dragging, handlers, zoomIn: () => setZoom((z) => Math.min(3, Number((z * 1.2).toFixed(2)))), zoomOut: () => setZoom((z) => Math.max(0.15, Number((z * 0.82).toFixed(2)))), fitCenter };
}

export const MermaidDiagramCanvas = forwardRef<MermaidCanvasHandle, MermaidDiagramCanvasProps>(function MermaidDiagramCanvas(
  { definition, onSelectNode },
  ref
) {
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const compiled = useMemo(() => compileGitDiagramMermaid(definition), [definition]);
  const { hostRef, svgMarkup, renderError } = useMermaidRender(compiled.code, compiled.idToDiagramNode, definition, onSelectNode);
  const vp = usePanZoom(viewportRef, hostRef, svgMarkup);

  useImperativeHandle(ref, () => ({
    exportSvgString: () => svgMarkup || null,
    exportPngDataUrl: async () => {
      const svgEl = hostRef.current?.querySelector("svg");
      return svgEl ? svgElementToPngDataUrl(svgEl) : null;
    },
  }), [svgMarkup, hostRef]);

  function handleCopy() {
    void navigator.clipboard.writeText(compiled.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="space-y-3">
      {renderError ? <Alert tone="error">Mermaid render error: {renderError}</Alert> : null}
      <div
        ref={viewportRef}
        {...vp.handlers}
        className={`relative rounded-xl border border-outline-variant bg-surface-container-lowest bg-[radial-gradient(#D0D7DE_1px,transparent_1px)] [background-size:20px_20px] shadow-card overflow-hidden h-[620px] select-none ${vp.dragging ? "cursor-grabbing" : "cursor-grab"}`}
      >
        <div className="absolute top-3.5 left-3.5 z-10 flex flex-wrap items-center gap-2">
          <Badge tone="secondary">Mermaid Engine (GitDiagram style)</Badge>
          {compiled.truncated ? <Badge tone="warning">Top {compiled.renderedNodes} nodes shown</Badge> : null}
          <span className="hidden sm:inline-block px-2.5 py-1 rounded-full bg-surface-container-lowest/90 border border-outline-variant/80 text-label-sm text-on-surface-variant">
            Drag to pan · Ctrl+Scroll to zoom · Click box to inspect
          </span>
        </div>
        <MermaidToolbar zoom={vp.zoom} showCode={showCode} copied={copied} onZoomIn={vp.zoomIn} onZoomOut={vp.zoomOut} onFitCenter={vp.fitCenter} onToggleCode={() => setShowCode((v) => !v)} onCopy={handleCopy} />
        <div className="w-full h-full flex items-center justify-center overflow-hidden">
          <div ref={hostRef} style={{ transform: `translate(${vp.pan.x}px, ${vp.pan.y}px) scale(${vp.zoom})`, transformOrigin: "center center" }} className="transition-transform duration-100 shrink-0" dangerouslySetInnerHTML={{ __html: svgMarkup }} />
        </div>
      </div>
      {showCode ? <pre className="p-4 rounded-xl bg-inverse-surface text-inverse-on-surface font-mono text-mono-sm overflow-x-auto max-h-80 shadow-card">{compiled.code}</pre> : null}
    </div>
  );
});
