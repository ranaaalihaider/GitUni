"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, Columns2, Layers } from "lucide-react";
import type { GraphDiffPayload, GraphEdgeRecord, GraphNodeRecord } from "@gituni/contracts";
import { Alert, Badge, Card } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import type { DiagramAvailability } from "@/lib/diagrams/availability";
import { DiagramsWorkspace } from "./DiagramsWorkspace";
import { ComparisonSideBySideView } from "./ComparisonSideBySideView";

export interface ComparisonWorkspaceProps {
  readonly comparisonId: string;
  readonly repositoryId: string;
  readonly repositoryName: string;
  readonly baseSnapshotId: string;
  readonly headSnapshotId: string;
  readonly baseSha: string;
  readonly headSha: string;
  readonly baseCommitMessage?: string | null;
  readonly headCommitMessage?: string | null;
  readonly availabilities: readonly DiagramAvailability[];
  readonly baseNodes: readonly GraphNodeRecord[];
  readonly baseEdges: readonly GraphEdgeRecord[];
  readonly headNodes: readonly GraphNodeRecord[];
  readonly headEdges: readonly GraphEdgeRecord[];
}

type CompareViewMode = "side-by-side" | "overlay";

function DeltaTile({ label, value }: { readonly label: string; readonly value: string | number }) {
  return (
    <Card interactive className="p-4 border-t-2 border-t-secondary">
      <div className="text-label-sm uppercase tracking-wide text-on-surface-variant">{label}</div>
      <div className="font-mono text-title-lg text-on-surface tabular-nums mt-1">{value}</div>
    </Card>
  );
}

function ComparisonSummaryStrip({ diff }: { readonly diff: GraphDiffPayload }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
      <DeltaTile label="Files (+ / − / ✎)" value={`+${diff.nodesAdded.length} / -${diff.nodesRemoved.length} / ~${diff.nodesModified.length}`} />
      <DeltaTile label="Edges (+ / −)" value={`+${diff.edgesAdded.length} / -${diff.edgesRemoved.length}`} />
      <DeltaTile label="Violations (New / Fixed)" value={`+${diff.violationsNew} / -${diff.violationsResolved}`} />
      <DeltaTile label="Cycles (New / Broken)" value={`+${diff.cyclesNew} / -${diff.cyclesBroken}`} />
      <DeltaTile label="Δ Avg CC" value={diff.metricDeltas.avg_cc ?? 0} />
      <DeltaTile label="Δ Avg MI" value={diff.metricDeltas.avg_mi ?? 0} />
    </div>
  );
}

function OverlayColorLegend({ baseSha, headSha }: { readonly baseSha: string; readonly headSha: string }) {
  return (
    <div className="px-4 py-2.5 rounded-xl border border-outline-variant bg-surface-container-lowest flex flex-wrap items-center justify-between gap-3 text-label-sm">
      <span className="font-medium text-on-surface">
        Overlay Diff: <span className="font-mono text-on-surface-variant">{baseSha.slice(0, 7)}</span> → <span className="font-mono text-secondary">{headSha.slice(0, 7)}</span>
      </span>
      <div className="flex flex-wrap items-center gap-4">
        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
          <span className="w-3 h-3 rounded-sm bg-[#16A34A]" aria-hidden="true" />Added (+ Green)
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium text-red-700 dark:text-red-400">
          <span className="w-3 h-3 rounded-sm bg-[#DC2626]" aria-hidden="true" />Removed (− Red Dashed)
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-400">
          <span className="w-3 h-3 rounded-sm bg-[#D97706]" aria-hidden="true" />Modified (~ Amber)
        </span>
        <span className="inline-flex items-center gap-1.5 text-on-surface-variant">
          <span className="w-3 h-3 rounded-sm bg-[#CBD5E1]" aria-hidden="true" />Unchanged (Muted)
        </span>
      </div>
    </div>
  );
}

function useComparisonDiff(comparisonId: string) {
  const [diff, setDiff] = useState<GraphDiffPayload | null>(null);
  const [diffError, setDiffError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/comparisons/${comparisonId}/diff`)
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as { diff?: { diff: GraphDiffPayload }; message?: string };
        if (cancelled) return;
        if (!res.ok) setDiffError(body.message ?? "Could not load graph diff.");
        else if (body.diff?.diff) setDiff(body.diff.diff);
      })
      .catch(() => { if (!cancelled) setDiffError("Network error while loading graph diff."); });
    return () => { cancelled = true; };
  }, [comparisonId]);
  return { diff, diffError };
}

function ComparisonHeaderBar(props: {
  readonly repositoryId: string;
  readonly repositoryName: string;
  readonly baseSha: string;
  readonly headSha: string;
  readonly baseMsg?: string | null;
  readonly headMsg?: string | null;
  readonly viewMode: CompareViewMode;
  readonly onViewMode: (m: CompareViewMode) => void;
  readonly onSwap: () => void;
}) {
  const pairMsg = props.baseMsg || props.headMsg ? `${props.baseMsg ?? props.baseSha.slice(0, 7)} → ${props.headMsg ?? props.headSha.slice(0, 7)}` : null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1 min-w-0">
        <h1 className="font-title text-headline-md text-on-surface">Compare Commits: {props.repositoryName}</h1>
        <div className="flex flex-wrap items-center gap-2 font-mono text-mono-sm text-on-surface-variant">
          <Badge tone="neutral">Commit 1 · {props.baseSha.slice(0, 7)}</Badge><span>→</span><Badge tone="secondary">Commit 2 · {props.headSha.slice(0, 7)}</Badge>
        </div>
        {pairMsg ? <p className="text-xs text-on-surface-variant truncate max-w-2xl" title={pairMsg}>{pairMsg}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center rounded-xl bg-surface p-1 border border-outline-variant shadow-sm" role="tablist" aria-label="Comparison view mode">
          <button type="button" role="tab" aria-selected={props.viewMode === "side-by-side"} onClick={() => props.onViewMode("side-by-side")} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-label-md font-medium transition-colors ${props.viewMode === "side-by-side" ? "bg-primary text-on-primary shadow-sm" : "text-on-surface-variant hover:text-on-surface"}`}>
            <Columns2 className="w-4 h-4" aria-hidden="true" />Side-by-Side
          </button>
          <button type="button" role="tab" aria-selected={props.viewMode === "overlay"} onClick={() => props.onViewMode("overlay")} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-label-md font-medium transition-colors ${props.viewMode === "overlay" ? "bg-primary text-on-primary shadow-sm" : "text-on-surface-variant hover:text-on-surface"}`}>
            <Layers className="w-4 h-4" aria-hidden="true" />Overlay Diff
          </button>
        </div>
        <Button size="sm" variant="outline" onClick={props.onSwap}><ArrowLeftRight className="w-4 h-4" aria-hidden="true" />Swap commits</Button>
        <Link href={`/repositories/${props.repositoryId}`} className="text-label-md text-secondary hover:underline px-1">Back to repo</Link>
      </div>
    </div>
  );
}

export function ComparisonWorkspace(props: ComparisonWorkspaceProps) {
  const [swapped, setSwapped] = useState(false);
  const [viewMode, setViewMode] = useState<CompareViewMode>("side-by-side");
  const { diff, diffError } = useComparisonDiff(props.comparisonId);

  const active = swapped
    ? { baseId: props.headSnapshotId, headId: props.baseSnapshotId, baseSha: props.headSha, headSha: props.baseSha, baseMsg: props.headCommitMessage, headMsg: props.baseCommitMessage, baseNodes: props.headNodes, baseEdges: props.headEdges, headNodes: props.baseNodes, headEdges: props.baseEdges }
    : { baseId: props.baseSnapshotId, headId: props.headSnapshotId, baseSha: props.baseSha, headSha: props.headSha, baseMsg: props.baseCommitMessage, headMsg: props.headCommitMessage, baseNodes: props.baseNodes, baseEdges: props.baseEdges, headNodes: props.headNodes, headEdges: props.headEdges };

  return (
    <div className="space-y-5">
      <ComparisonHeaderBar repositoryId={props.repositoryId} repositoryName={props.repositoryName} baseSha={active.baseSha} headSha={active.headSha} baseMsg={active.baseMsg} headMsg={active.headMsg} viewMode={viewMode} onViewMode={setViewMode} onSwap={() => setSwapped((s) => !s)} />
      {diffError ? <Alert tone="warning">{diffError}</Alert> : null}
      {diff && !diff.compatible ? <Alert tone="warning"><strong>Extractor/config mismatch ({diff.incompatibleReason}):</strong> Side-by-Side still works; reanalyze the older commit for strict Overlay Diff compatibility.</Alert> : null}
      {diff && diff.compatible ? <ComparisonSummaryStrip diff={diff} /> : null}
      {viewMode === "side-by-side" ? (
        <ComparisonSideBySideView baseSnapshotId={active.baseId} headSnapshotId={active.headId} baseSha={active.baseSha} headSha={active.headSha} availabilities={props.availabilities} baseNodes={active.baseNodes} baseEdges={active.baseEdges} headNodes={active.headNodes} headEdges={active.headEdges} />
      ) : (
        <div className="space-y-3">
          <OverlayColorLegend baseSha={active.baseSha} headSha={active.headSha} />
          <DiagramsWorkspace analysisSnapshotId={active.headId} compareSnapshotId={active.baseId} availabilities={props.availabilities} graphNodes={active.headNodes} graphEdges={active.headEdges} />
        </div>
      )}
    </div>
  );
}
