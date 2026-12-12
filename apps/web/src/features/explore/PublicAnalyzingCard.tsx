"use client";

import { useEffect, useState } from "react";
import { Award, CheckCircle2, Cpu, GitBranch, Lock, Network, Package, ShieldCheck, Terminal } from "lucide-react";
import { Card } from "@/components/ui/Primitives";

interface StageSpec {
  readonly title: string;
  readonly shortLabel: string;
  readonly terminalLog: string;
  readonly pct: number;
  readonly icon: typeof GitBranch;
}

const PIPELINE_STAGES: readonly StageSpec[] = [
  { title: "GitHub Metadata & Commit", shortLabel: "Metadata", terminalLog: "GET /repos → resolving default branch & pinned HEAD commit SHA", pct: 18, icon: GitBranch },
  { title: "Safe Archive Extraction", shortLabel: "Retrieve", terminalLog: "streaming tarball into isolated ephemeral directory (0 execution)", pct: 38, icon: Package },
  { title: "AST Metrics & 5-Layer Secrets", shortLabel: "AST Scan", terminalLog: "parsing TypeScript AST · computing CC, Cognitive, MI & scanning secrets", pct: 64, icon: Cpu },
  { title: "Dependency Graph & Tarjan SCC", shortLabel: "Graph", terminalLog: "resolving imports, barrels, Clean Architecture layers & circular cycles", pct: 84, icon: Network },
  { title: "1–100 Scorecard & 18 Diagrams", shortLabel: "Blueprints", terminalLog: "scoring 10 weighted benchmarks & preparing 18 interactive diagrams", pct: 96, icon: Award },
];

function extractRepoDisplay(url: string): string {
  const cleaned = url.trim().replace(/^https?:\/\/(?:www\.)?github\.com\//i, "").replace(/\.git$/i, "").replace(/\/+$/, "");
  return cleaned || url;
}

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function StageRow({ spec, idx, stageIndex }: { readonly spec: StageSpec; readonly idx: number; readonly stageIndex: number }) {
  const Icon = spec.icon;
  const done = idx < stageIndex;
  const active = idx === stageIndex;
  const rowCls = active ? "border-primary/50 bg-primary/[0.06] shadow-sm scale-[1.01]" : done ? "border-success/35 bg-success-container/35" : "border-outline-variant/60 bg-surface/50 opacity-65";
  const iconCls = active ? "bg-primary text-on-primary shadow-btn-primary" : done ? "bg-success text-on-success" : "bg-surface-container text-on-surface-variant";
  const pillCls = done ? "bg-success-container text-on-success-container border border-success/30" : active ? "bg-secondary-container text-on-secondary-container border border-secondary/40" : "bg-surface-container text-on-surface-variant";

  return (
    <div className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border transition-all duration-300 ${rowCls}`}>
      <div className="flex items-center gap-3 min-w-0">
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${iconCls}`}>
          {done ? <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> : <Icon className={`w-4 h-4 ${active ? "animate-pulse" : ""}`} aria-hidden="true" />}
        </div>
        <div className="min-w-0">
          <div className={`text-xs font-semibold truncate ${active ? "text-on-surface" : done ? "text-on-success-container" : "text-on-surface-variant"}`}>{spec.title}</div>
          {active ? (
            <div className="font-mono text-[11px] text-primary truncate flex items-center gap-1 mt-0.5">
              <Terminal className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{spec.terminalLog}</span>
            </div>
          ) : null}
        </div>
      </div>
      <span className={`font-mono text-[10px] font-bold uppercase px-2 py-0.5 rounded-full shrink-0 ${pillCls}`}>
        {done ? "Done" : active ? "Running" : "Queued"}
      </span>
    </div>
  );
}

function AnalyzingHeroHeader(props: { readonly repoDisplay: string; readonly elapsedSec: number; readonly pct: number; readonly stageIndex: number; readonly current: StageSpec }) {
  return (
    <div className="bg-header text-on-header px-6 py-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative w-11 h-11 rounded-xl bg-on-header/10 border border-on-header/20 flex items-center justify-center shrink-0">
            <span className="absolute inset-1.5 rounded-lg border-2 border-secondary/75 border-t-transparent animate-spin" aria-hidden="true" />
            <Cpu className="w-4 h-4 text-secondary" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-secondary/20 text-secondary border border-secondary/35">
                <span className="w-1.5 h-1.5 rounded-full bg-secondary animate-ping" />Live AST Pipeline
              </span>
              <span className="font-mono text-xs text-on-header/70 tabular-nums">{formatElapsed(props.elapsedSec)}</span>
            </div>
            <h1 className="font-headline text-title-lg text-on-header truncate mt-1">{props.repoDisplay}</h1>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="font-mono text-2xl font-bold text-secondary tabular-nums leading-none">{props.pct}%</div>
          <div className="font-mono text-[10px] uppercase tracking-wider text-on-header/70 mt-1">Stage {props.stageIndex + 1} of {PIPELINE_STAGES.length}</div>
        </div>
      </div>
      <div className="space-y-1.5">
        <div className="h-2.5 w-full rounded-full bg-on-header/15 overflow-hidden">
          <div className="h-full rounded-full bg-secondary transition-all duration-700 ease-out" style={{ width: `${props.pct}%` }} />
        </div>
        <div className="flex items-center justify-between font-mono text-[10px] text-on-header/70">
          <span>{props.current.shortLabel} · {props.current.title}</span>
          <span>Ephemeral Analysis</span>
        </div>
      </div>
    </div>
  );
}

export function PublicAnalyzingCard({ repoUrl, stageIndex }: { readonly repoUrl: string; readonly stageIndex: number }) {
  const [elapsedSec, setElapsedSec] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const clampedIdx = Math.max(0, Math.min(PIPELINE_STAGES.length - 1, stageIndex));
  const current = PIPELINE_STAGES[clampedIdx]!;
  const pct = Math.min(97, current.pct + Math.min(3, Math.floor(elapsedSec / 3)));

  return (
    <Card className="max-w-3xl mx-auto overflow-hidden border-outline-variant shadow-elevated">
      <AnalyzingHeroHeader repoDisplay={extractRepoDisplay(repoUrl)} elapsedSec={elapsedSec} pct={pct} stageIndex={clampedIdx} current={current} />
      <div className="p-5 sm:p-6 space-y-2.5 bg-surface-container-lowest">
        {PIPELINE_STAGES.map((spec, idx) => <StageRow key={spec.title} spec={spec} idx={idx} stageIndex={clampedIdx} />)}
      </div>
      <div className="px-6 py-3 bg-surface border-t border-outline-variant flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-on-surface-variant">
        <span className="inline-flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-success" aria-hidden="true" />Zero code execution</span>
        <span className="inline-flex items-center gap-1.5"><Lock className="w-3.5 h-3.5 text-primary" aria-hidden="true" />Ephemeral RAM only · 0 DB rows saved</span>
        <span>18 Diagrams · 1–100 Scorecard</span>
      </div>
    </Card>
  );
}
