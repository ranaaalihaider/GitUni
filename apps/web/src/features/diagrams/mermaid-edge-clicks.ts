import type { DiagramEdge } from "@gituni/contracts";
import type { GitDiagramEdgeMeta } from "@/lib/diagrams/gitdiagram-engine";

export type DiagramToolMode = "select" | "pan";

export interface HoveredEdgeInfo {
  readonly source: string;
  readonly target: string;
  readonly kind: string;
  readonly label?: string;
  readonly isViolation?: boolean;
  readonly estimated?: boolean;
}

interface BoundEdgeItem<T> {
  readonly payload: T;
  readonly sourceMermaidId: string | null;
  readonly targetMermaidId: string | null;
  readonly info: HoveredEdgeInfo;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const NODE_SELECTOR = "g.node, g.classGroup, g[id^='classId-'], g[id^='entity-']";

function addSvgTitle(el: Element, text: string): void {
  const existing = el.querySelector("title");
  if (existing) { existing.textContent = text; return; }
  const t = document.createElementNS(SVG_NS, "title");
  t.textContent = text;
  el.appendChild(t);
}

function findNodeElement(host: HTMLDivElement, mermaidId: string | null): Element | null {
  if (!mermaidId) return null;
  for (const el of host.querySelectorAll(NODE_SELECTOR)) {
    const id = el.getAttribute("id") ?? "";
    if (
      id === mermaidId ||
      id.includes(`-${mermaidId}-`) ||
      id.startsWith(`flowchart-${mermaidId}-`) ||
      id.startsWith(`classId-${mermaidId}-`) ||
      id.startsWith(`entity-${mermaidId}-`)
    ) {
      return el;
    }
  }
  return null;
}

function getPathEndpoints(el: SVGElement): { readonly start: { x: number; y: number }; readonly end: { x: number; y: number } } | null {
  if (el instanceof SVGGeometryElement) {
    try {
      const len = el.getTotalLength();
      if (Number.isFinite(len) && len > 0) {
        const p0 = el.getPointAtLength(0);
        const p1 = el.getPointAtLength(len);
        return { start: { x: p0.x, y: p0.y }, end: { x: p1.x, y: p1.y } };
      }
    } catch { /* fallback to line coords */ }
  }
  const x1 = Number.parseFloat(el.getAttribute("x1") ?? "");
  const y1 = Number.parseFloat(el.getAttribute("y1") ?? "");
  const x2 = Number.parseFloat(el.getAttribute("x2") ?? "");
  const y2 = Number.parseFloat(el.getAttribute("y2") ?? "");
  if ([x1, y1, x2, y2].every(Number.isFinite)) return { start: { x: x1, y: y1 }, end: { x: x2, y: y2 } };
  return null;
}

function createEndpointBadge(pt: { x: number; y: number }, text: string, fill: string): SVGGElement {
  const g = document.createElementNS(SVG_NS, "g");
  g.setAttribute("class", "gituni-edge-flow-overlay-marker");
  g.style.pointerEvents = "none";

  const dot = document.createElementNS(SVG_NS, "circle");
  dot.setAttribute("cx", String(pt.x));
  dot.setAttribute("cy", String(pt.y));
  dot.setAttribute("r", "7");
  dot.setAttribute("fill", fill);
  dot.setAttribute("stroke", "#FFFFFF");
  dot.setAttribute("stroke-width", "2.5");
  dot.setAttribute("class", "gituni-endpoint-dot");
  g.appendChild(dot);

  const bw = text.length * 7 + 14;
  const rx = pt.x - bw / 2;
  const ry = pt.y - 28;
  const rect = document.createElementNS(SVG_NS, "rect");
  rect.setAttribute("x", String(rx));
  rect.setAttribute("y", String(ry));
  rect.setAttribute("width", String(bw));
  rect.setAttribute("height", "18");
  rect.setAttribute("rx", "9");
  rect.setAttribute("fill", fill);
  rect.setAttribute("stroke", "#FFFFFF");
  rect.setAttribute("stroke-width", "1.5");
  g.appendChild(rect);

  const lbl = document.createElementNS(SVG_NS, "text");
  lbl.setAttribute("x", String(pt.x));
  lbl.setAttribute("y", String(ry + 12.5));
  lbl.setAttribute("text-anchor", "middle");
  lbl.setAttribute("fill", "#FFFFFF");
  lbl.setAttribute("font-size", "10");
  lbl.setAttribute("font-weight", "700");
  lbl.setAttribute("font-family", "Inter, ui-sans-serif, system-ui, sans-serif");
  lbl.textContent = text;
  g.appendChild(lbl);
  return g;
}

function clearFlowHighlight(host: HTMLDivElement): void {
  host.querySelectorAll(".gituni-edge-flow-overlay, .gituni-edge-flow-overlay-marker").forEach((el) => el.remove());
  host.querySelectorAll(".gituni-edge-dimmed").forEach((el) => el.classList.remove("gituni-edge-dimmed"));
  host.querySelectorAll(".gituni-edge-base-active").forEach((el) => el.classList.remove("gituni-edge-base-active"));
  host.querySelectorAll(".gituni-edge-label-active").forEach((el) => el.classList.remove("gituni-edge-label-active"));
  host.querySelectorAll(".gituni-node-dimmed").forEach((el) => el.classList.remove("gituni-node-dimmed"));
  host.querySelectorAll(".gituni-node-endpoint-src").forEach((el) => el.classList.remove("gituni-node-endpoint-src"));
  host.querySelectorAll(".gituni-node-endpoint-tgt").forEach((el) => el.classList.remove("gituni-node-endpoint-tgt"));
}

function activateFlowHighlight<T>(params: {
  readonly host: HTMLDivElement;
  readonly allPaths: readonly SVGElement[];
  readonly allLabels: readonly Element[];
  readonly idx: number;
  readonly item: BoundEdgeItem<T>;
}): void {
  const { host, allPaths, allLabels, idx, item } = params;
  clearFlowHighlight(host);
  const pathEl = allPaths[idx];
  if (!pathEl) return;

  allPaths.forEach((p, i) => { if (i !== idx) p.classList.add("gituni-edge-dimmed"); });
  allLabels.forEach((l, i) => { if (i !== idx) l.classList.add("gituni-edge-dimmed"); });
  pathEl.classList.add("gituni-edge-base-active");
  allLabels[idx]?.classList.add("gituni-edge-label-active");

  const flowClone = pathEl.cloneNode(false) as SVGElement;
  flowClone.removeAttribute("id");
  flowClone.removeAttribute("style");
  flowClone.setAttribute("class", "gituni-edge-flow-overlay");
  pathEl.parentNode?.insertBefore(flowClone, pathEl.nextSibling);

  const pts = getPathEndpoints(pathEl);
  if (pts && pathEl.parentNode) {
    pathEl.parentNode.appendChild(createEndpointBadge(pts.start, "FROM", "#059669"));
    pathEl.parentNode.appendChild(createEndpointBadge(pts.end, "TO", "#DC2626"));
  }

  const srcEl = findNodeElement(host, item.sourceMermaidId);
  const tgtEl = findNodeElement(host, item.targetMermaidId);
  if (srcEl || tgtEl) {
    host.querySelectorAll(NODE_SELECTOR).forEach((n) => { if (n !== srcEl && n !== tgtEl) n.classList.add("gituni-node-dimmed"); });
    srcEl?.classList.add("gituni-node-endpoint-src");
    tgtEl?.classList.add("gituni-node-endpoint-tgt");
  }
}

function collectEdgeDomElements(host: HTMLDivElement): { readonly paths: SVGElement[]; readonly labels: Element[] } {
  const flowPaths = [...host.querySelectorAll<SVGElement>("g.edgePaths path.flowchart-link, path.flowchart-link")];
  if (flowPaths.length > 0) return { paths: flowPaths, labels: [...host.querySelectorAll("g.edgeLabels > g.edgeLabel")] };
  const classPaths = [...host.querySelectorAll<SVGElement>("path.relation")];
  if (classPaths.length > 0) return { paths: classPaths, labels: [...host.querySelectorAll("g.edgeLabels > g.edgeLabel")] };
  const erPaths = [...host.querySelectorAll<SVGElement>("path.er.relationshipLine")];
  if (erPaths.length > 0) return { paths: erPaths, labels: [...host.querySelectorAll("text.er.relationshipLabel")] };
  const seqLines = [...host.querySelectorAll<SVGElement>(".messageLine0, .messageLine1")];
  if (seqLines.length > 0) return { paths: seqLines, labels: [...host.querySelectorAll(".messageText")] };
  return { paths: [], labels: [] };
}

function attachTargetEvents<T>(opts: {
  readonly target: Element;
  readonly host: HTMLDivElement;
  readonly allPaths: readonly SVGElement[];
  readonly allLabels: readonly Element[];
  readonly idx: number;
  readonly item: BoundEdgeItem<T>;
  readonly toolModeRef: { readonly current: DiagramToolMode };
  readonly onSelect: (payload: T) => void;
  readonly onHover?: (info: HoveredEdgeInfo | null) => void;
}): void {
  const { target, host, allPaths, allLabels, idx, item, toolModeRef, onSelect, onHover } = opts;
  let downX = 0;
  let downY = 0;
  target.addEventListener("mouseenter", () => {
    if (toolModeRef.current !== "select") return;
    activateFlowHighlight({ host, allPaths, allLabels, idx, item });
    onHover?.(item.info);
  });
  target.addEventListener("mouseleave", () => { clearFlowHighlight(host); onHover?.(null); });
  target.addEventListener("mousedown", (evt) => { const me = evt as MouseEvent; downX = me.clientX; downY = me.clientY; });
  target.addEventListener("click", (evt) => {
    if (toolModeRef.current !== "select") return;
    const me = evt as MouseEvent;
    if (Math.hypot(me.clientX - downX, me.clientY - downY) > 6) return;
    evt.stopPropagation();
    onSelect(item.payload);
  });
}

function bindUnifiedEdges<T>(opts: {
  readonly host: HTMLDivElement;
  readonly items: readonly BoundEdgeItem<T>[];
  readonly toolModeRef: { readonly current: DiagramToolMode };
  readonly onSelect: (payload: T) => void;
  readonly onHover?: (info: HoveredEdgeInfo | null) => void;
}): void {
  const { host, items, toolModeRef, onSelect, onHover } = opts;
  if (items.length === 0) return;
  host.querySelectorAll(".gituni-edge-hit, .gituni-edge-flow-overlay, .gituni-edge-flow-overlay-marker").forEach((el) => el.remove());
  clearFlowHighlight(host);

  const { paths, labels } = collectEdgeDomElements(host);

  paths.forEach((pathEl, idx) => {
    const item = items[idx];
    if (!item) return;
    const tag = item.info.isViolation ? (item.info.estimated ? "REVIEW · " : "VIOLATION · ") : "";
    const tip = `${tag}FROM: ${item.info.source}  ──[${item.info.label ?? item.info.kind}]──▶  TO: ${item.info.target} · Click for source proof`;
    pathEl.style.cursor = "pointer";
    addSvgTitle(pathEl, tip);

    const hitClone = pathEl.cloneNode(false) as SVGElement;
    hitClone.removeAttribute("id");
    hitClone.removeAttribute("marker-start");
    hitClone.removeAttribute("marker-end");
    hitClone.setAttribute("class", "gituni-edge-hit");
    hitClone.style.stroke = "transparent";
    hitClone.style.strokeWidth = "16px";
    hitClone.style.fill = "none";
    hitClone.style.cursor = "pointer";
    hitClone.style.pointerEvents = "stroke";
    addSvgTitle(hitClone, tip);

    attachTargetEvents({ target: hitClone, host, allPaths: paths, allLabels: labels, idx, item, toolModeRef, onSelect, onHover });
    attachTargetEvents({ target: pathEl, host, allPaths: paths, allLabels: labels, idx, item, toolModeRef, onSelect, onHover });
    pathEl.parentNode?.insertBefore(hitClone, pathEl.nextSibling);
  });

  labels.forEach((labelEl, idx) => {
    const item = items[idx];
    if (!item) return;
    const htmlEl = labelEl as HTMLElement;
    htmlEl.style.cursor = "pointer";
    htmlEl.style.pointerEvents = "all";
    addSvgTitle(labelEl, `FROM: ${item.info.source} → TO: ${item.info.target} · Click for source proof`);
    attachTargetEvents({ target: labelEl, host, allPaths: paths, allLabels: labels, idx, item, toolModeRef, onSelect, onHover });
  });
}

export function bindMermaidEdgeClicks(opts: {
  readonly host: HTMLDivElement;
  readonly orderedEdges: readonly DiagramEdge[];
  readonly idToDiagramNode: Readonly<Record<string, string>>;
  readonly toolModeRef: { readonly current: DiagramToolMode };
  readonly onSelectEdge: (edge: DiagramEdge) => void;
  readonly onHoverEdge?: (info: HoveredEdgeInfo | null) => void;
}): void {
  const diagramToMermaid = new Map<string, string>();
  for (const [mid, did] of Object.entries(opts.idToDiagramNode)) diagramToMermaid.set(did, mid);
  const items: BoundEdgeItem<DiagramEdge>[] = opts.orderedEdges.map((edge) => ({
    payload: edge,
    sourceMermaidId: diagramToMermaid.get(edge.source) ?? null,
    targetMermaidId: diagramToMermaid.get(edge.target) ?? null,
    info: {
      source: edge.source, target: edge.target, kind: edge.kind,
      label: typeof edge.attrs.label === "string" ? edge.attrs.label : edge.kind,
      isViolation: Boolean(edge.attrs.is_violation), estimated: edge.attrs.is_estimated,
    },
  }));
  bindUnifiedEdges({ host: opts.host, items, toolModeRef: opts.toolModeRef, onSelect: opts.onSelectEdge, onHover: opts.onHoverEdge });
}

export function bindGitDiagramEdgeClicks(opts: {
  readonly host: HTMLDivElement;
  readonly edgeEvidence: readonly GitDiagramEdgeMeta[];
  readonly toolModeRef: { readonly current: DiagramToolMode };
  readonly onSelectEdge: (edge: GitDiagramEdgeMeta) => void;
  readonly onHoverEdge?: (info: HoveredEdgeInfo | null) => void;
}): void {
  const items: BoundEdgeItem<GitDiagramEdgeMeta>[] = opts.edgeEvidence.map((edge) => ({
    payload: edge,
    sourceMermaidId: edge.sourceMermaidId,
    targetMermaidId: edge.targetMermaidId,
    info: {
      source: edge.sourceLabel, target: edge.targetLabel, kind: edge.kind,
      label: edge.label, isViolation: edge.isViolation, estimated: edge.estimated,
    },
  }));
  bindUnifiedEdges({ host: opts.host, items, toolModeRef: opts.toolModeRef, onSelect: opts.onSelectEdge, onHover: opts.onHoverEdge });
}
