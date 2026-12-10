/**
 * High-definition vector SVG and 4x Retina PNG exporters for live rendered Mermaid SVGs.
 * Uses the true SVG viewBox (independent of pan/zoom CSS transforms) so exports match
 * the exact preview and remain razor-sharp when zoomed.
 */

export interface SvgBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const SVG_PAD = 24;
const MAX_CANVAS_EDGE = 7680;
const MAX_CANVAS_PIXELS = 36_000_000;

export function measureSvgBounds(svgEl: SVGSVGElement): SvgBounds {
  const vb = svgEl.viewBox?.baseVal;
  if (vb && vb.width > 0 && vb.height > 0) {
    return { x: vb.x, y: vb.y, width: vb.width, height: vb.height };
  }
  const wAttr = Number.parseFloat(svgEl.getAttribute("width") ?? "");
  const hAttr = Number.parseFloat(svgEl.getAttribute("height") ?? "");
  if (Number.isFinite(wAttr) && wAttr > 0 && Number.isFinite(hAttr) && hAttr > 0) {
    return { x: 0, y: 0, width: wAttr, height: hAttr };
  }
  try {
    const box = svgEl.getBBox();
    if (box.width > 0 && box.height > 0) {
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    }
  } catch {
    // Detached SVG fallback
  }
  return { x: 0, y: 0, width: 1200, height: 800 };
}

export function computeExactSvgFit(vp: HTMLDivElement | null, svgEl: SVGSVGElement | null): { readonly zoom: number; readonly pan: { readonly x: number; readonly y: number } } {
  if (!vp || !svgEl) return { zoom: 1, pan: { x: 0, y: 0 } };
  const b = measureSvgBounds(svgEl);
  const natW = Math.max(1, b.width);
  const natH = Math.max(1, b.height);
  svgEl.style.width = `${natW}px`;
  svgEl.style.height = `${natH}px`;
  svgEl.style.maxWidth = "none";
  svgEl.style.display = "block";
  const availW = Math.max(120, vp.clientWidth - 48);
  const availH = Math.max(120, vp.clientHeight - 132);
  const rawScale = Math.min(availW / natW, availH / natH);
  const zoom = Number(Math.max(0.04, Math.min(1.5, rawScale)).toFixed(3));
  return { zoom, pan: { x: 0, y: 18 } };
}

function cloneNormalizedSvg(svgEl: SVGSVGElement, targetW?: number, targetH?: number): {
  readonly svgString: string;
  readonly outW: number;
  readonly outH: number;
} {
  const b = measureSvgBounds(svgEl);
  const vbX = b.x - SVG_PAD;
  const vbY = b.y - SVG_PAD;
  const vbW = Math.ceil(b.width + SVG_PAD * 2);
  const vbH = Math.ceil(b.height + SVG_PAD * 2);
  const outW = targetW ?? vbW;
  const outH = targetH ?? vbH;

  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.querySelectorAll(".gituni-edge-hit, .gituni-edge-flow-overlay, .gituni-edge-flow-overlay-marker").forEach((el) => el.remove());
  clone.querySelectorAll(".gituni-edge-dimmed, .gituni-edge-base-active, .gituni-edge-label-active, .gituni-node-dimmed, .gituni-node-endpoint-src, .gituni-node-endpoint-tgt").forEach((el) => {
    el.classList.remove("gituni-edge-dimmed", "gituni-edge-base-active", "gituni-edge-label-active", "gituni-node-dimmed", "gituni-node-endpoint-src", "gituni-node-endpoint-tgt");
  });
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
  clone.setAttribute("viewBox", `${vbX} ${vbY} ${vbW} ${vbH}`);
  clone.setAttribute("width", String(outW));
  clone.setAttribute("height", String(outH));
  clone.style.maxWidth = "none";
  clone.style.backgroundColor = "#FFFFFF";

  const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  bg.setAttribute("x", String(vbX));
  bg.setAttribute("y", String(vbY));
  bg.setAttribute("width", String(vbW));
  bg.setAttribute("height", String(vbH));
  bg.setAttribute("fill", "#FFFFFF");
  clone.insertBefore(bg, clone.firstChild);

  const raw = new XMLSerializer().serializeToString(clone);
  return { svgString: `<?xml version="1.0" encoding="UTF-8"?>\n${raw}`, outW, outH };
}

export function buildStandaloneSvgString(svgEl: SVGSVGElement): string {
  return cloneNormalizedSvg(svgEl).svgString;
}

function computeHdDimensions(natW: number, natH: number): { readonly w: number; readonly h: number } {
  const desiredScale = 4;
  const maxByEdge = Math.min(MAX_CANVAS_EDGE / natW, MAX_CANVAS_EDGE / natH);
  const maxByArea = Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, natW * natH));
  const scale = Math.max(1, Math.min(desiredScale, maxByEdge, maxByArea));
  return { w: Math.round(natW * scale), h: Math.round(natH * scale) };
}

export async function exportSvgElementToHdPngBlob(svgEl: SVGSVGElement): Promise<Blob | null> {
  const b = measureSvgBounds(svgEl);
  const natW = Math.ceil(b.width + SVG_PAD * 2);
  const natH = Math.ceil(b.height + SVG_PAD * 2);
  const { w, h } = computeHdDimensions(natW, natH);
  const { svgString } = cloneNormalizedSvg(svgEl, w, h);
  const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) { resolve(null); return; }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob((blob) => resolve(blob), "image/png");
    };
    img.onerror = () => resolve(null);
    img.src = svgUrl;
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
