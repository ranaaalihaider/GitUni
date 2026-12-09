import type { DiagramEdge } from "@gituni/contracts";

function addSvgTitle(el: Element, text: string): void {
  const existing = el.querySelector("title");
  if (existing) {
    existing.textContent = text;
    return;
  }
  const t = document.createElementNS("http://www.w3.org/2000/svg", "title");
  t.textContent = text;
  el.appendChild(t);
}

function attachSafeClick(el: Element, edge: DiagramEdge, onSelectEdge: (edge: DiagramEdge) => void): void {
  let downX = 0;
  let downY = 0;
  el.addEventListener("mousedown", (evt) => {
    const me = evt as MouseEvent;
    downX = me.clientX;
    downY = me.clientY;
  });
  el.addEventListener("click", (evt) => {
    const me = evt as MouseEvent;
    if (Math.hypot(me.clientX - downX, me.clientY - downY) > 6) return;
    evt.stopPropagation();
    onSelectEdge(edge);
  });
}

function bindEdgePathWithHitArea(
  pathEl: SVGElement,
  edge: DiagramEdge,
  tooltip: string,
  onSelectEdge: (edge: DiagramEdge) => void
): void {
  pathEl.style.cursor = "pointer";
  addSvgTitle(pathEl, tooltip);

  const origStrokeWidth = pathEl.style.strokeWidth || pathEl.getAttribute("stroke-width") || "";
  const highlight = (on: boolean) => {
    pathEl.style.strokeWidth = on ? "4px" : origStrokeWidth;
    pathEl.style.filter = on ? "drop-shadow(0 0 3px rgba(220, 38, 38, 0.45))" : "";
  };

  // Wide invisible stroke clone so even thin 1.5px lines are effortless to click
  const hitClone = pathEl.cloneNode(false) as SVGElement;
  hitClone.removeAttribute("id");
  hitClone.removeAttribute("marker-start");
  hitClone.removeAttribute("marker-end");
  hitClone.setAttribute("class", "gituni-edge-hit");
  hitClone.style.stroke = "transparent";
  hitClone.style.strokeWidth = "14px";
  hitClone.style.fill = "none";
  hitClone.style.cursor = "pointer";
  hitClone.style.pointerEvents = "stroke";
  addSvgTitle(hitClone, tooltip);

  hitClone.addEventListener("mouseenter", () => highlight(true));
  hitClone.addEventListener("mouseleave", () => highlight(false));
  attachSafeClick(hitClone, edge, onSelectEdge);

  pathEl.addEventListener("mouseenter", () => highlight(true));
  pathEl.addEventListener("mouseleave", () => highlight(false));
  attachSafeClick(pathEl, edge, onSelectEdge);

  pathEl.parentNode?.insertBefore(hitClone, pathEl.nextSibling);
}

function collectEdgeDomElements(host: HTMLDivElement): {
  readonly paths: SVGElement[];
  readonly labels: Element[];
} {
  const flowPaths = [...host.querySelectorAll<SVGElement>("g.edgePaths path.flowchart-link, path.flowchart-link")];
  if (flowPaths.length > 0) {
    return {
      paths: flowPaths,
      labels: [...host.querySelectorAll("g.edgeLabels > g.edgeLabel")],
    };
  }
  const classPaths = [...host.querySelectorAll<SVGElement>("path.relation")];
  if (classPaths.length > 0) {
    return {
      paths: classPaths,
      labels: [...host.querySelectorAll("g.edgeLabels > g.edgeLabel")],
    };
  }
  const erPaths = [...host.querySelectorAll<SVGElement>("path.er.relationshipLine")];
  if (erPaths.length > 0) {
    return {
      paths: erPaths,
      labels: [...host.querySelectorAll("text.er.relationshipLabel")],
    };
  }
  const seqLines = [...host.querySelectorAll<SVGElement>(".messageLine0, .messageLine1")];
  if (seqLines.length > 0) {
    return {
      paths: seqLines,
      labels: [...host.querySelectorAll(".messageText")],
    };
  }
  return { paths: [], labels: [] };
}

export function bindMermaidEdgeClicks(
  host: HTMLDivElement,
  orderedEdges: readonly DiagramEdge[],
  onSelectEdge: (edge: DiagramEdge) => void
): void {
  if (orderedEdges.length === 0) return;
  host.querySelectorAll(".gituni-edge-hit").forEach((el) => el.remove());

  const { paths, labels } = collectEdgeDomElements(host);

  paths.forEach((pathEl, idx) => {
    const edge = orderedEdges[idx];
    if (!edge) return;
    const tag = edge.attrs.is_violation ? "VIOLATION · " : "";
    const tip = `${tag}Click for code proof: ${edge.kind} (${edge.source} → ${edge.target})`;
    bindEdgePathWithHitArea(pathEl, edge, tip, onSelectEdge);
  });

  labels.forEach((labelEl, idx) => {
    const edge = orderedEdges[idx];
    if (!edge) return;
    const htmlEl = labelEl as HTMLElement;
    htmlEl.style.cursor = "pointer";
    htmlEl.style.pointerEvents = "all";
    addSvgTitle(labelEl, `Click for code proof: ${edge.kind} (${edge.source} → ${edge.target})`);
    attachSafeClick(labelEl, edge, onSelectEdge);
  });
}
