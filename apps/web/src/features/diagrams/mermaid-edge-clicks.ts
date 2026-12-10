import type { DiagramEdge } from "@gituni/contracts";
import type { GitDiagramEdgeMeta } from "@/lib/diagrams/gitdiagram-engine";

export type DiagramToolMode = "select" | "pan";

export interface HoveredEdgeInfo {
  readonly source: string;
  readonly target: string;
  readonly kind: string;
  readonly label?: string;
  readonly isViolation?: boolean;
}

interface BoundEdgeItem<T> {
  readonly payload: T;
  readonly sourceMermaidId: string | null;
  readonly targetMermaidId: string | null;
  readonly info: HoveredEdgeInfo;
}

function addSvgTitle(el: Element, text: string): void {
  const existing = el.querySelector("title");
  if (existing) { existing.textContent = text; return; }
  const t = document.createElementNS("http://www.w3.org/2000/svg", "title");
  t.textContent = text;
  el.appendChild(t);
}

function findNodeElement(host: HTMLDivElement, mermaidId: string | null): Element | null {
  if (!mermaidId) return null;
  const nodes = host.querySelectorAll("g.node, g.classGroup, g[id^='classId-'], g[id^='entity-']");
  for (const el of nodes) {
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

function clearFlowHighlight(host: HTMLDivElement): void {
  host.querySelectorAll(".gituni-edge-flow-overlay").forEach((el) => el.remove());
  host.querySelectorAll(".gituni-edge-dimmed").forEach((el) => el.classList.remove("gituni-edge-dimmed"));
  host.querySelectorAll(".gituni-edge-base-active").forEach((el) => el.classList.remove("gituni-edge-base-active"));
  host.querySelectorAll(".gituni-edge-label-active").forEach((el) => el.classList.remove("gituni-edge-label-active"));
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

  findNodeElement(host, item.sourceMermaidId)?.classList.add("gituni-node-endpoint-src");
  findNodeElement(host, item.targetMermaidId)?.classList.add("gituni-node-endpoint-tgt");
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
  target.addEventListener("mouseleave", () => {
    clearFlowHighlight(host);
    onHover?.(null);
  });
  target.addEventListener("mousedown", (evt) => {
    const me = evt as MouseEvent;
    downX = me.clientX;
    downY = me.clientY;
  });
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
  host.querySelectorAll(".gituni-edge-hit, .gituni-edge-flow-overlay").forEach((el) => el.remove());
  clearFlowHighlight(host);

  const { paths, labels } = collectEdgeDomElements(host);

  paths.forEach((pathEl, idx) => {
    const item = items[idx];
    if (!item) return;
    const tag = item.info.isViolation ? "VIOLATION · " : "";
    const tip = `${tag}${item.info.source} → ${item.info.target} (${item.info.label ?? item.info.kind}) · Click for source proof`;
    pathEl.style.cursor = "pointer";
    addSvgTitle(pathEl, tip);

    const hitClone = pathEl.cloneNode(false) as SVGElement;
    hitClone.removeAttribute("id");
    hitClone.removeAttribute("marker-start");
    hitClone.removeAttribute("marker-end");
    hitClone.setAttribute("class", "gituni-edge-hit");
    hitClone.style.stroke = "transparent";
    hitClone.style.strokeWidth = "15px";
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
    addSvgTitle(labelEl, `${item.info.source} → ${item.info.target} · Click for source proof`);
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
      source: edge.source,
      target: edge.target,
      kind: edge.kind,
      label: typeof edge.attrs.label === "string" ? edge.attrs.label : edge.kind,
      isViolation: Boolean(edge.attrs.is_violation),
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
      source: edge.sourceLabel,
      target: edge.targetLabel,
      kind: edge.kind,
      label: edge.label,
      isViolation: edge.isViolation,
    },
  }));
  bindUnifiedEdges({ host: opts.host, items, toolModeRef: opts.toolModeRef, onSelect: opts.onSelectEdge, onHover: opts.onHoverEdge });
}
