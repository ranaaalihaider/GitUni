"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { DiagramDefinitionV1, DiagramEdge } from "@gituni/contracts";
import { Alert, Badge } from "@/components/ui/Primitives";
import { compileGitDiagramMermaid } from "@/lib/diagrams/mermaid-dsl";
import { buildStandaloneSvgString, exportSvgElementToHdPngBlob, measureSvgBounds } from "./export-hd";
import { bindMermaidEdgeClicks, type DiagramToolMode, type HoveredEdgeInfo } from "./mermaid-edge-clicks";
import { DiagramCanvasToolbar, HoveredFlowBanner, useEscapeToExitPreview } from "./DiagramCanvasToolbar";

export interface MermaidCanvasHandle {
  readonly exportSvgString: () => string | null;
  readonly exportPngBlob: () => Promise<Blob | null>;
}

export interface MermaidDiagramCanvasProps {
  readonly definition: DiagramDefinitionV1;
  readonly onSelectNode: (nodeId: string, sourceIds: readonly string[]) => void;
  readonly onSelectEdge?: (edge: DiagramEdge) => void;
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

function bindNodeClicks(opts: {
  readonly host: HTMLDivElement;
  readonly idMap: Readonly<Record<string, string>>;
  readonly definition: DiagramDefinitionV1;
  readonly toolModeRef: { readonly current: DiagramToolMode };
  readonly onSelectNode: (nodeId: string, sourceIds: readonly string[]) => void;
}): void {
  const { host, idMap, definition, toolModeRef, onSelectNode } = opts;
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
      if (toolModeRef.current !== "select") return;
      evt.stopPropagation();
      onSelectNode(diagramNode.id, diagramNode.source_ids);
    });
  });
}

function useMermaidRender(params: {
  readonly code: string;
  readonly idMap: Readonly<Record<string, string>>;
  readonly orderedEdges: readonly DiagramEdge[];
  readonly definition: DiagramDefinitionV1;
  readonly toolModeRef: { readonly current: DiagramToolMode };
  readonly onSelectNode: (nodeId: string, sourceIds: readonly string[]) => void;
  readonly onSelectEdge?: (edge: DiagramEdge) => void;
  readonly onHoverEdge: (info: HoveredEdgeInfo | null) => void;
}) {
  const { code, idMap, orderedEdges, definition, toolModeRef, onSelectNode, onSelectEdge, onHoverEdge } = params;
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
    if (!hostRef.current || !svgMarkup) return;
    bindNodeClicks({ host: hostRef.current, idMap, definition, toolModeRef, onSelectNode });
    if (onSelectEdge) {
      bindMermaidEdgeClicks({ host: hostRef.current, orderedEdges, idToDiagramNode: idMap, toolModeRef, onSelectEdge, onHoverEdge });
    }
  }, [svgMarkup, idMap, orderedEdges, definition, toolModeRef, onSelectNode, onSelectEdge, onHoverEdge]);

  return { hostRef, svgMarkup, renderError };
}

function useInteractivePanZoom(opts: {
  readonly viewportRef: React.RefObject<HTMLDivElement | null>;
  readonly hostRef: React.RefObject<HTMLDivElement | null>;
  readonly svgMarkup: string;
  readonly toolMode: DiagramToolMode;
  readonly isPreview: boolean;
}) {
  const { viewportRef, hostRef, svgMarkup, toolMode, isPreview } = opts;
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  const fitCenter = useCallback(() => {
    const vp = viewportRef.current;
    const svgEl = hostRef.current?.querySelector("svg");
    if (!vp || !svgEl) { setZoom(1); setPan({ x: 0, y: 0 }); return; }
    const b = measureSvgBounds(svgEl);
    const availW = Math.max(200, vp.clientWidth - 64);
    const availH = Math.max(200, vp.clientHeight - 104);
    setZoom(Number(Math.max(0.15, Math.min(1.25, Math.min(availW / b.width, availH / b.height))).toFixed(2)));
    setPan({ x: 0, y: 12 });
  }, [viewportRef, hostRef]);

  useEffect(() => {
    if (!svgMarkup) return;
    const raf = window.requestAnimationFrame(() => { fitCenter(); });
    return () => window.cancelAnimationFrame(raf);
  }, [svgMarkup, isPreview, fitCenter]);

  const handlers = {
    onWheel: (e: React.WheelEvent<HTMLDivElement>) => {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom((z) => Math.max(0.15, Math.min(3.5, Number((z * (e.deltaY < 0 ? 1.1 : 0.9)).toFixed(2))))); }
    },
    onMouseDown: (e: React.MouseEvent<HTMLDivElement>) => {
      if (toolMode !== "pan" && e.button !== 1) return;
      e.preventDefault();
      setDragging(true);
      dragOrigin.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
    },
    onMouseMove: (e: React.MouseEvent<HTMLDivElement>) => {
      if (!dragging) return;
      setPan({ x: dragOrigin.current.panX + (e.clientX - dragOrigin.current.x), y: dragOrigin.current.panY + (e.clientY - dragOrigin.current.y) });
    },
    onMouseUp: () => setDragging(false),
    onMouseLeave: () => setDragging(false),
  };

  return { zoom, pan, dragging, handlers, zoomIn: () => setZoom((z) => Math.min(3.5, Number((z * 1.2).toFixed(2)))), zoomOut: () => setZoom((z) => Math.max(0.15, Number((z * 0.82).toFixed(2)))), fitCenter };
}

export const MermaidDiagramCanvas = forwardRef<MermaidCanvasHandle, MermaidDiagramCanvasProps>(function MermaidDiagramCanvas(
  { definition, onSelectNode, onSelectEdge },
  ref
) {
  const [toolMode, setToolMode] = useState<DiagramToolMode>("select");
  const [isPreview, setIsPreview] = useState(false);
  const [hoveredEdge, setHoveredEdge] = useState<HoveredEdgeInfo | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);
  const toolModeRef = useRef<DiagramToolMode>(toolMode);
  toolModeRef.current = toolMode;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const compiled = useMemo(() => compileGitDiagramMermaid(definition), [definition]);
  const { hostRef, svgMarkup, renderError } = useMermaidRender({ code: compiled.code, idMap: compiled.idToDiagramNode, orderedEdges: compiled.orderedEdges, definition, toolModeRef, onSelectNode, onSelectEdge, onHoverEdge: setHoveredEdge });
  const vp = useInteractivePanZoom({ viewportRef, hostRef, svgMarkup, toolMode, isPreview });

  useEscapeToExitPreview(isPreview, () => setIsPreview(false));

  useImperativeHandle(ref, () => ({
    exportSvgString: () => { const s = hostRef.current?.querySelector("svg"); return s ? buildStandaloneSvgString(s) : (svgMarkup || null); },
    exportPngBlob: async () => { const s = hostRef.current?.querySelector("svg"); return s ? exportSvgElementToHdPngBlob(s) : null; },
  }), [svgMarkup, hostRef]);

  function handleCopy() { void navigator.clipboard.writeText(compiled.code); setCopied(true); setTimeout(() => setCopied(false), 1800); }
  const cursorClass = toolMode === "pan" ? (vp.dragging ? "cursor-grabbing gituni-pan-mode" : "cursor-grab gituni-pan-mode") : "cursor-default";

  return (
    <div className="space-y-3">
      {renderError ? <Alert tone="error">Mermaid render error: {renderError}</Alert> : null}
      <div
        ref={viewportRef}
        {...vp.handlers}
        className={`${isPreview ? "fixed inset-0 z-50 rounded-none h-screen w-screen" : "relative rounded-xl h-[620px]"} border border-outline-variant bg-surface-container-lowest bg-[radial-gradient(#D0D7DE_1px,transparent_1px)] [background-size:20px_20px] shadow-card overflow-hidden select-none ${cursorClass}`}
      >
        <div className="absolute top-3.5 left-3.5 z-20 flex flex-wrap items-center gap-2">
          <Badge tone="secondary">Mermaid Static Engine</Badge>
          {compiled.truncated ? <Badge tone="warning">Top {compiled.renderedNodes} nodes shown</Badge> : null}
          <span className="hidden lg:inline-block px-2.5 py-1 rounded-full bg-surface-container-lowest/90 border border-outline-variant/80 text-label-sm text-on-surface-variant">
            {toolMode === "select" ? "Arrow mode · Hover line to trace red flow · Click for code proof" : "Hand mode · Drag to pan · Ctrl+Scroll to zoom"}
          </span>
        </div>
        <DiagramCanvasToolbar toolMode={toolMode} onToolMode={(m) => { setToolMode(m); if (m === "pan") setHoveredEdge(null); }} zoom={vp.zoom} onZoomIn={vp.zoomIn} onZoomOut={vp.zoomOut} onFit={vp.fitCenter} isPreview={isPreview} onTogglePreview={() => setIsPreview((v) => !v)} showCode={showCode} onToggleCode={() => setShowCode((v) => !v)} copied={copied} onCopy={handleCopy} />
        <div className="w-full h-full flex items-center justify-center overflow-hidden">
          <div ref={hostRef} style={{ transform: `translate(${vp.pan.x}px, ${vp.pan.y}px) scale(${vp.zoom})`, transformOrigin: "center center" }} className="transition-transform duration-100 shrink-0" dangerouslySetInnerHTML={{ __html: svgMarkup }} />
        </div>
        <HoveredFlowBanner hovered={hoveredEdge} />
      </div>
      {showCode ? <pre className="p-4 rounded-xl bg-inverse-surface text-inverse-on-surface font-mono text-mono-sm overflow-x-auto max-h-80 shadow-card">{compiled.code}</pre> : null}
    </div>
  );
});
