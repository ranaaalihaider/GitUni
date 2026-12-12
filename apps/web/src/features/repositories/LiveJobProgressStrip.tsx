"use client";

import { CheckCircle2, Clock, Cpu, Database, Loader2, Package } from "lucide-react";
import type { AnalysisJobStatus } from "@gituni/contracts";

interface LiveStageDef {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  readonly minPct: number;
  readonly icon: typeof Clock;
}

const JOB_STAGES: readonly LiveStageDef[] = [
  { key: "queued", label: "Queued", description: "Waiting for background worker to claim commit job…", minPct: 8, icon: Clock },
  { key: "retrieving", label: "Retrieving", description: "Downloading & safely extracting commit archive from GitHub…", minPct: 22, icon: Package },
  { key: "analyzing", label: "Analyzing AST", description: "Parsing TypeScript AST, complexity metrics, 5-layer secrets & dependency graph…", minPct: 55, icon: Cpu },
  { key: "persisting", label: "Saving Snapshot", description: "Persisting snapshot, 1–100 quality scorecard & diagrams…", minPct: 88, icon: Database },
];

function resolveStageIdx(status: AnalysisJobStatus, stage: string): number {
  if (status === "pending") return 0;
  const s = stage.toLowerCase();
  if (s.includes("persist") || s.includes("sav")) return 3;
  if (s.includes("analy") || s.includes("graph") || s.includes("metric")) return 2;
  if (s.includes("retriev") || s.includes("clone") || s.includes("fetch")) return 1;
  return 0;
}

export interface LiveJobProgressStripProps {
  readonly status: AnalysisJobStatus;
  readonly stage: string;
  readonly progress: number;
}

export function LiveJobProgressStrip({ status, stage, progress }: LiveJobProgressStripProps) {
  if (status !== "pending" && status !== "processing") return null;
  const activeIdx = resolveStageIdx(status, stage);
  const current = JOB_STAGES[activeIdx]!;
  const pct = Math.max(current.minPct, Math.min(99, Number.isFinite(progress) ? progress : current.minPct));

  return (
    <div className="mt-3 rounded-xl border border-primary/30 bg-primary/[0.04] p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-primary text-on-primary shrink-0">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <span className="font-mono text-xs font-bold text-on-surface">{current.label}</span>
            <span className="text-xs text-on-surface-variant ml-2 hidden sm:inline">{current.description}</span>
          </div>
        </div>
        <span className="font-mono text-xs font-bold text-primary tabular-nums">{pct}%</span>
      </div>

      <div className="h-2 w-full rounded-full bg-surface-container-high overflow-hidden">
        <div className="h-full rounded-full bg-primary transition-all duration-700 ease-out" style={{ width: `${pct}%` }} />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {JOB_STAGES.map((st, idx) => {
          const done = idx < activeIdx;
          const active = idx === activeIdx;
          const Icon = st.icon;
          return (
            <div
              key={st.key}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-md border font-mono text-[10px] transition-colors ${
                done
                  ? "border-success/35 bg-success-container/40 text-on-success-container font-semibold"
                  : active
                    ? "border-primary/45 bg-surface-container-lowest text-primary font-bold shadow-xs"
                    : "border-outline-variant/60 bg-surface/50 text-on-surface-variant/70"
              }`}
            >
              {done ? <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" /> : <Icon className={`w-3 h-3 shrink-0 ${active ? "animate-pulse" : ""}`} aria-hidden="true" />}
              <span className="truncate">{st.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
