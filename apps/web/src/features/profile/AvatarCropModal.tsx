"use client";

import { useEffect, useRef, useState } from "react";
import { Move, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/Button";

export interface AvatarCropModalProps {
  readonly file: File | null;
  readonly saving: boolean;
  readonly onCancel: () => void;
  readonly onSave: (croppedDataUrl: string) => void;
}

const VIEW_SIZE = 240;
const OUTPUT_SIZE = 256;

function clampOffset(val: number, renderedDim: number): number {
  const maxShift = Math.max(0, (renderedDim - VIEW_SIZE) / 2);
  return Math.max(-maxShift, Math.min(maxShift, val));
}

function renderCroppedCanvas(img: HTMLImageElement, zoom: number, offset: { x: number; y: number }): string {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const baseScale = Math.max(VIEW_SIZE / natW, VIEW_SIZE / natH);
  const scale = baseScale * zoom;
  const dispW = natW * scale;
  const dispH = natH * scale;
  const left = (VIEW_SIZE - dispW) / 2 + offset.x;
  const top = (VIEW_SIZE - dispH) / 2 + offset.y;

  const sx = Math.max(0, -left / scale);
  const sy = Math.max(0, -top / scale);
  const sw = Math.min(natW - sx, VIEW_SIZE / scale);
  const sh = Math.min(natH - sy, VIEW_SIZE / scale);

  const canvas = document.createElement("canvas");
  canvas.width = OUTPUT_SIZE;
  canvas.height = OUTPUT_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
  return canvas.toDataURL("image/jpeg", 0.88);
}

function CropControls(props: {
  readonly zoom: number;
  readonly onZoom: (z: number) => void;
  readonly onReset: () => void;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <button type="button" aria-label="Zoom out" onClick={() => props.onZoom(Math.max(1, Number((props.zoom - 0.15).toFixed(2))))} className="p-1.5 rounded-md border border-outline-variant bg-surface hover:bg-surface-container text-on-surface">
        <ZoomOut className="w-4 h-4" aria-hidden="true" />
      </button>
      <input
        type="range"
        min={1}
        max={3}
        step={0.05}
        value={props.zoom}
        onChange={(e) => props.onZoom(Number(e.target.value))}
        aria-label="Zoom level"
        className="flex-1 accent-primary cursor-pointer"
      />
      <button type="button" aria-label="Zoom in" onClick={() => props.onZoom(Math.min(3, Number((props.zoom + 0.15).toFixed(2))))} className="p-1.5 rounded-md border border-outline-variant bg-surface hover:bg-surface-container text-on-surface">
        <ZoomIn className="w-4 h-4" aria-hidden="true" />
      </button>
      <button type="button" onClick={props.onReset} title="Reset position & zoom" className="p-1.5 rounded-md border border-outline-variant bg-surface hover:bg-surface-container text-on-surface-variant hover:text-on-surface">
        <RotateCcw className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function useImagePreview(file: File | null) {
  const [url, setUrl] = useState<string | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!file) { setUrl(null); setDims(null); return; }
    const objUrl = URL.createObjectURL(file);
    setUrl(objUrl);
    return () => URL.revokeObjectURL(objUrl);
  }, [file]);

  return { url, dims, setDims, imgRef };
}

function CropStageViewport(props: {
  readonly url: string;
  readonly imgRef: React.RefObject<HTMLImageElement | null>;
  readonly dispW: number;
  readonly dispH: number;
  readonly offset: { readonly x: number; readonly y: number };
  readonly onLoadDims: (d: { w: number; h: number }) => void;
  readonly onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  readonly onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  readonly onPointerEnd: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div
        onPointerDown={props.onPointerDown}
        onPointerMove={props.onPointerMove}
        onPointerUp={props.onPointerEnd}
        onPointerCancel={props.onPointerEnd}
        style={{ width: VIEW_SIZE, height: VIEW_SIZE }}
        className="relative rounded-2xl overflow-hidden bg-black/90 cursor-grab active:cursor-grabbing select-none touch-none ring-2 ring-primary/40"
      >
        <img
          ref={props.imgRef}
          src={props.url}
          alt="Crop preview"
          draggable={false}
          onLoad={(e) => props.onLoadDims({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          style={{ width: props.dispW, height: props.dispH, left: (VIEW_SIZE - props.dispW) / 2 + props.offset.x, top: (VIEW_SIZE - props.dispH) / 2 + props.offset.y }}
          className="absolute max-w-none pointer-events-none"
        />
        <div className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-white/90 shadow-[0_0_0_999px_rgba(0,0,0,0.45)]" />
      </div>
      <span className="inline-flex items-center gap-1.5 text-xs text-on-surface-variant">
        <Move className="w-3.5 h-3.5" aria-hidden="true" />Drag photo to reposition · Use slider to zoom
      </span>
    </div>
  );
}

export function AvatarCropModal({ file, saving, onCancel, onSave }: AvatarCropModalProps) {
  const { url, dims, setDims, imgRef } = useImagePreview(file);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; x: number; y: number; ox: number; oy: number }>({ active: false, x: 0, y: 0, ox: 0, oy: 0 });

  useEffect(() => { setZoom(1); setOffset({ x: 0, y: 0 }); }, [file]);
  if (!file || !url) return null;

  const baseScale = dims ? Math.max(VIEW_SIZE / dims.w, VIEW_SIZE / dims.h) : 1;
  const dispW = dims ? dims.w * baseScale * zoom : VIEW_SIZE;
  const dispH = dims ? dims.h * baseScale * zoom : VIEW_SIZE;
  const applyZoom = (nextZoom: number) => {
    setZoom(nextZoom);
    if (dims) setOffset((o) => ({ x: clampOffset(o.x, dims.w * baseScale * nextZoom), y: clampOffset(o.y, dims.h * baseScale * nextZoom) }));
  };
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { active: true, x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    setOffset({ x: clampOffset(dragRef.current.ox + (e.clientX - dragRef.current.x), dispW), y: clampOffset(dragRef.current.oy + (e.clientY - dragRef.current.y), dispH) });
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Adjust profile picture" className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-outline-variant bg-surface-container-lowest shadow-elevated overflow-hidden">
        <div className="px-5 py-3.5 border-b border-outline-variant bg-surface flex items-center justify-between">
          <h2 className="font-title text-title-sm text-on-surface">Adjust Profile Picture</h2>
          <button type="button" onClick={onCancel} aria-label="Close crop dialog" className="p-1 rounded-md text-on-surface-variant hover:text-on-surface"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-5 space-y-4">
          <CropStageViewport url={url} imgRef={imgRef} dispW={dispW} dispH={dispH} offset={offset} onLoadDims={setDims} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerEnd={() => { dragRef.current.active = false; }} />
          <CropControls zoom={zoom} onZoom={applyZoom} onReset={() => { setZoom(1); setOffset({ x: 0, y: 0 }); }} />
        </div>
        <div className="px-5 py-3.5 border-t border-outline-variant bg-surface flex items-center justify-end gap-2">
          <Button size="sm" variant="outline" disabled={saving} onClick={onCancel}>Cancel</Button>
          <Button size="sm" variant="primary" disabled={saving || !dims} onClick={() => { if (imgRef.current) onSave(renderCroppedCanvas(imgRef.current, zoom, offset)); }}>{saving ? "Saving…" : "Save Photo"}</Button>
        </div>
      </div>
    </div>
  );
}
