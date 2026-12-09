"use client";

import type { HeroSlideMeta } from "./landingData";

const EXTRACTED_FILES = [
  { path: "src/app/api/orders/route.ts", layer: "api", cc: "3.1", status: "parsed" },
  { path: "src/lib/domain/billing.ts", layer: "logic", cc: "4.2", status: "parsed" },
  { path: "src/components/CartDrawer.tsx", layer: "ui", cc: "2.4", status: "parsed" },
  { path: "src/db/repositories/orders.ts", layer: "data", cc: "1.9", status: "parsed" },
] as const;

const METRIC_CHIPS = [
  { label: "Avg CC", value: "2.9", tone: "text-success" },
  { label: "Maintainability", value: "74.2", tone: "text-primary" },
  { label: "Modularity Q", value: "0.46", tone: "text-secondary" },
  { label: "TS Strict", value: "100%", tone: "text-success" },
] as const;

function CodeExtractionSlide() {
  return (
    <div className="animate-slide-enter relative rounded-lg border border-outline-variant bg-surface p-4 overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-6 h-10 bg-gradient-to-b from-primary/15 via-primary/5 to-transparent animate-scan-sweep" />
      <div className="flex items-center justify-between text-[11px] font-mono text-on-surface-variant pb-2.5 border-b border-outline-variant/70">
        <span>$ gituni scan --ast --commit 96be4f0</span>
        <span className="inline-flex items-center gap-1.5 text-success font-semibold">
          <span className="w-2 h-2 rounded-full bg-success animate-pulse" />
          AST Active
        </span>
      </div>
      <div className="mt-3 space-y-2">
        {EXTRACTED_FILES.map((file) => (
          <div key={file.path} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-surface-container-lowest border border-outline-variant/70 font-mono text-[11px]">
            <span className="truncate text-on-surface">{file.path}</span>
            <div className="flex items-center gap-2 shrink-0">
              <span className="px-1.5 py-0.5 rounded bg-surface-container text-on-surface-variant">{file.layer}</span>
              <span className="text-primary font-semibold">CC {file.cc}</span>
              <span className="text-success">✓</span>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {METRIC_CHIPS.map((m) => (
          <div key={m.label} className="rounded bg-surface-container-lowest border border-outline-variant/70 px-2 py-1.5 text-center">
            <div className="font-mono text-[10px] text-on-surface-variant">{m.label}</div>
            <div className={`font-mono text-xs font-bold tabular-nums ${m.tone}`}>{m.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function DiagramGenerationSlide() {
  return (
    <div className="animate-slide-enter rounded-lg border border-outline-variant bg-surface p-4">
      <div className="flex items-center justify-between text-[11px] font-mono pb-2 border-b border-outline-variant/70">
        <span className="text-on-surface font-semibold">DG-09 · Layered Architecture</span>
        <span className="px-2 py-0.5 rounded bg-primary-container text-on-primary-container font-semibold">Auto-Fit · 17 Views</span>
      </div>
      <svg viewBox="0 0 460 195" className="w-full h-[185px] mt-2" role="img" aria-label="Animated layered architecture diagram">
        <rect x="14" y="14" width="120" height="44" rx="8" className="fill-surface-container-lowest stroke-primary" strokeWidth="1.6" />
        <text x="74" y="34" textAnchor="middle" className="fill-on-surface font-mono text-[11px] font-semibold">src/app/page.tsx</text>
        <text x="74" y="49" textAnchor="middle" className="fill-on-surface-variant font-mono text-[9px]">Presentation · RSC</text>

        <rect x="172" y="14" width="120" height="44" rx="8" className="fill-surface-container-lowest stroke-secondary" strokeWidth="1.6" />
        <text x="232" y="34" textAnchor="middle" className="fill-on-surface font-mono text-[11px] font-semibold">src/app/api/*</text>
        <text x="232" y="49" textAnchor="middle" className="fill-on-surface-variant font-mono text-[9px]">Route Handlers</text>

        <rect x="328" y="14" width="118" height="44" rx="8" className="fill-surface-container-lowest stroke-success" strokeWidth="1.6" />
        <text x="387" y="34" textAnchor="middle" className="fill-on-surface font-mono text-[11px] font-semibold">src/lib/domain</text>
        <text x="387" y="49" textAnchor="middle" className="fill-on-surface-variant font-mono text-[9px]">Business Logic</text>

        <rect x="172" y="128" width="120" height="46" rx="8" className="fill-surface-container-lowest stroke-warning" strokeWidth="1.6" />
        <text x="232" y="148" textAnchor="middle" className="fill-on-surface font-mono text-[11px] font-semibold">src/db/schema</text>
        <text x="232" y="163" textAnchor="middle" className="fill-on-surface-variant font-mono text-[9px]">PostgreSQL · ER</text>

        <path d="M134 36 H170" className="stroke-primary animate-dash-flow" strokeWidth="2" fill="none" />
        <path d="M292 36 H326" className="stroke-secondary animate-dash-flow" strokeWidth="2" fill="none" />
        <path d="M387 58 V150 H294" className="stroke-success animate-dash-flow" strokeWidth="2" fill="none" />
        <path d="M232 58 V126" className="stroke-warning animate-dash-flow" strokeWidth="2" fill="none" />

        <rect x="20" y="138" width="110" height="28" rx="6" className="fill-surface-container stroke-outline-variant" strokeWidth="1" />
        <text x="75" y="156" textAnchor="middle" className="fill-on-surface-variant font-mono text-[10px]">Mermaid · SVG · PNG</text>
      </svg>
    </div>
  );
}

function GraphGenerationSlide() {
  return (
    <div className="animate-slide-enter rounded-lg border border-outline-variant bg-surface p-4">
      <div className="flex items-center justify-between text-[11px] font-mono pb-2 border-b border-outline-variant/70">
        <span className="text-on-surface font-semibold">Attributed Dependency Graph</span>
        <span className="px-2 py-0.5 rounded bg-error-container text-on-error-container font-semibold">1 Violation · 0 Cycles</span>
      </div>
      <svg viewBox="0 0 460 195" className="w-full h-[185px] mt-2" role="img" aria-label="Animated dependency graph with layer violation highlight">
        <line x1="88" y1="54" x2="225" y2="96" className="stroke-outline animate-dash-flow" strokeWidth="1.8" />
        <line x1="225" y1="96" x2="368" y2="54" className="stroke-primary animate-dash-flow" strokeWidth="2" />
        <line x1="225" y1="96" x2="352" y2="152" className="stroke-success animate-dash-flow" strokeWidth="2" />
        <line x1="88" y1="148" x2="225" y2="96" className="stroke-outline animate-dash-flow" strokeWidth="1.8" />
        <path d="M88 54 Q225 8 368 54" className="stroke-error animate-dash-flow" strokeWidth="2.2" fill="none" />

        <g className="animate-pulse-node" style={{ transformOrigin: "225px 96px" }}>
          <circle cx="225" cy="96" r="24" className="fill-primary/20" />
          <circle cx="225" cy="96" r="15" className="fill-primary stroke-surface" strokeWidth="2" />
          <text x="225" y="100" textAnchor="middle" className="fill-on-primary font-mono text-[10px] font-bold">★ Hub</text>
        </g>

        <circle cx="88" cy="54" r="13" className="fill-secondary stroke-surface" strokeWidth="2" />
        <text x="88" y="82" textAnchor="middle" className="fill-on-surface font-mono text-[10px]">UI Client</text>

        <circle cx="88" cy="148" r="11" className="fill-primary/80 stroke-surface" strokeWidth="2" />
        <text x="88" y="174" textAnchor="middle" className="fill-on-surface-variant font-mono text-[10px]">Hooks</text>

        <circle cx="368" cy="54" r="13" className="fill-error stroke-surface" strokeWidth="2" />
        <text x="368" y="82" textAnchor="middle" className="fill-error font-mono text-[10px] font-semibold">DB Client (!)</text>

        <circle cx="352" cy="152" r="12" className="fill-success stroke-surface" strokeWidth="2" />
        <text x="352" y="178" textAnchor="middle" className="fill-on-surface-variant font-mono text-[10px]">Domain API</text>

        <rect x="168" y="6" width="124" height="20" rx="4" className="fill-error-container" />
        <text x="230" y="19" textAnchor="middle" className="fill-on-error-container font-mono text-[9px] font-semibold">Layer Violation Detected</text>
      </svg>
    </div>
  );
}

const SCORE_BARS = [
  { label: "Layer Violations (16%)", value: "100%", width: "100%", tone: "bg-success" },
  { label: "Circular Cycles (14%)", value: "100%", width: "100%", tone: "bg-success" },
  { label: "Cyclomatic CC (13%)", value: "94%", width: "94%", tone: "bg-primary" },
  { label: "Modularity Q (10%)", value: "82%", width: "82%", tone: "bg-secondary" },
] as const;

function ScorecardSummarySlide() {
  return (
    <div className="animate-slide-enter rounded-lg border border-outline-variant bg-surface p-4 space-y-3">
      <div className="flex items-center justify-between pb-2 border-b border-outline-variant/70">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-wider text-on-surface-variant">Weighted Quality Scorecard</div>
          <div className="font-mono text-sm font-bold text-on-surface">main @ 96be4f0 · Saved</div>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-mono text-xs font-bold">Good</span>
          <span className="font-mono text-xl font-bold text-on-surface tabular-nums">92/100</span>
        </div>
      </div>
      <div className="space-y-2">
        {SCORE_BARS.map((bar) => (
          <div key={bar.label} className="space-y-1">
            <div className="flex justify-between font-mono text-[11px]">
              <span className="text-on-surface-variant">{bar.label}</span>
              <span className="text-on-surface font-semibold tabular-nums">{bar.value}</span>
            </div>
            <div className="h-1.5 rounded-full bg-surface-container overflow-hidden">
              <div className={`h-full rounded-full ${bar.tone} animate-bar-grow`} style={{ width: bar.width }} />
            </div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2 pt-1">
        <div className="rounded p-2 bg-primary-container/60 border border-primary/25 font-mono text-[10px]">
          <div className="font-bold text-primary">1. Verdict</div>
          <div className="text-on-surface-variant mt-0.5">Clean acyclic core</div>
        </div>
        <div className="rounded p-2 bg-success-container/60 border border-success/25 font-mono text-[10px]">
          <div className="font-bold text-success">2. Strengths</div>
          <div className="text-on-surface-variant mt-0.5">0 cycles · strict TS</div>
        </div>
        <div className="rounded p-2 bg-warning-container/60 border border-warning/25 font-mono text-[10px]">
          <div className="font-bold text-warning">3. Fixes</div>
          <div className="text-on-surface-variant mt-0.5">+6 pts via MI &gt; 65</div>
        </div>
      </div>
    </div>
  );
}

export interface HeroSlideVisualProps {
  readonly slideId: HeroSlideMeta["id"];
}

export function HeroSlideVisual({ slideId }: HeroSlideVisualProps) {
  if (slideId === "extraction") return <CodeExtractionSlide />;
  if (slideId === "diagrams") return <DiagramGenerationSlide />;
  if (slideId === "graph") return <GraphGenerationSlide />;
  return <ScorecardSummarySlide />;
}
