import { GitFork } from "lucide-react";
import { Badge } from "@/components/ui/Primitives";

export interface GraphPreviewCardProps {
  readonly repositoryLabel?: string;
}

const PREVIEW_NODES = [
  { x: 16, y: 40, w: 132, label: "apps/web", sub: "fan-out: 8", box: "fill-surface-container-lowest stroke-secondary", txt: "fill-on-surface", subTxt: "fill-on-surface-variant" },
  { x: 16, y: 168, w: 132, label: "apps/api", sub: "fan-out: 5", box: "fill-surface-container-lowest stroke-outline-variant", txt: "fill-on-surface", subTxt: "fill-on-surface-variant" },
  { x: 232, y: 24, w: 126, label: "pkg/logic", sub: "cohesion: 0.91", box: "fill-secondary-container stroke-secondary", txt: "fill-on-secondary-container", subTxt: "fill-on-secondary-container" },
  { x: 232, y: 106, w: 126, label: "pkg/core", sub: "coupling: 0.21", box: "fill-surface-container-lowest stroke-outline-variant", txt: "fill-on-surface", subTxt: "fill-on-surface-variant" },
  { x: 422, y: 72, w: 104, label: "pkg/db", sub: "fan-in: 14", box: "fill-success-container stroke-primary", txt: "fill-on-success-container", subTxt: "fill-on-success-container" },
  { x: 422, y: 172, w: 104, label: "pkg/shared", sub: "0 cycles", box: "fill-surface-container-lowest stroke-outline-variant", txt: "fill-on-surface", subTxt: "fill-on-surface-variant" },
] as const;

const PREVIEW_EDGES = [
  { d: "M 148 64 C 195 64, 195 48, 232 48", cls: "stroke-secondary", w: 2 },
  { d: "M 148 64 C 195 64, 195 130, 232 130", cls: "stroke-secondary", w: 2 },
  { d: "M 148 192 C 195 192, 195 130, 232 130", cls: "stroke-outline", w: 1.5 },
  { d: "M 358 48 C 395 48, 395 96, 422 96", cls: "stroke-primary", w: 2 },
  { d: "M 358 130 C 395 130, 395 96, 422 96", cls: "stroke-primary", w: 2 },
  { d: "M 358 130 C 395 130, 395 196, 422 196", cls: "stroke-outline", w: 1.5 },
] as const;

export function GraphPreviewCard({ repositoryLabel = "calcom/cal.com" }: GraphPreviewCardProps) {
  return (
    <div className="rounded-lg border border-outline-variant bg-surface-container-lowest overflow-hidden shadow-sm">
      <div className="px-5 py-3.5 bg-surface border-b border-outline-variant flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <GitFork className="w-4 h-4 text-on-surface-variant" aria-hidden="true" />
          <span className="font-mono text-mono-md text-on-surface">{repositoryLabel}</span>
        </div>
        <Badge tone="success">
          <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true" />
          Illustrative Preview
        </Badge>
      </div>
      <div className="p-5 bg-surface-container-lowest">
        <svg viewBox="0 0 540 250" className="w-full h-60" role="img" aria-label="Dependency graph preview showing connected Next.js packages">
          <defs>
            <pattern id="tech-grid" width="20" height="20" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1" className="fill-outline-variant" />
            </pattern>
          </defs>
          <rect width="540" height="250" fill="url(#tech-grid)" opacity="0.5" />
          {PREVIEW_EDGES.map((e) => (
            <path key={e.d} d={e.d} className={e.cls} strokeWidth={e.w} fill="none" />
          ))}
          {PREVIEW_NODES.map((n) => (
            <g key={n.label}>
              <rect x={n.x} y={n.y} width={n.w} height="48" rx="8" className={n.box} strokeWidth="1.5" />
              <text x={n.x + 12} y={n.y + 21} className={`${n.txt} font-mono`} fontSize="12" fontWeight="600">{n.label}</text>
              <text x={n.x + 12} y={n.y + 37} className={`${n.subTxt} font-mono`} fontSize="10">{n.sub}</text>
            </g>
          ))}
        </svg>
      </div>
      <div className="px-5 py-3 bg-surface border-t border-outline-variant flex flex-wrap items-center justify-between gap-3">
        <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">418 modules · 1,284 edges</span>
        <span className="font-mono text-mono-sm text-primary tabular-nums">0 circular dependencies</span>
      </div>
    </div>
  );
}
