"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight } from "lucide-react";
import type { GraphDiffPayload, GraphEdgeRecord, GraphNodeRecord } from "@gituni/contracts";
import { Alert, Badge, Card } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import type { DiagramAvailability } from "@/lib/diagrams/availability";
import { COMPARISON_SUPPORTED_TYPES } from "@/lib/diagrams/types";
import { DiagramsWorkspace } from "./DiagramsWorkspace";

export interface ComparisonWorkspaceProps {
  readonly comparisonId: string;
  readonly repositoryId: string;
  readonly repositoryName: string;
  readonly baseSnapshotId: string;
  readonly headSnapshotId: string;
  readonly baseSha: string;
  readonly headSha: string;
  readonly availabilities: readonly DiagramAvailability[];
  readonly headNodes: readonly GraphNodeRecord[];
  readonly headEdges: readonly GraphEdgeRecord[];
}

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

export function ComparisonWorkspace(props: ComparisonWorkspaceProps) {
  const [swapped, setSwapped] = useState(false);
  const { diff, diffError } = useComparisonDiff(props.comparisonId);
  const activeBaseId = swapped ? props.headSnapshotId : props.baseSnapshotId;
  const activeHeadId = swapped ? props.baseSnapshotId : props.headSnapshotId;
  const activeBaseSha = swapped ? props.headSha : props.baseSha;
  const activeHeadSha = swapped ? props.baseSha : props.headSha;
  const compareAvailabilities = props.availabilities.filter((a) => COMPARISON_SUPPORTED_TYPES.has(a.diagramType));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-title text-headline-md text-on-surface">Comparison: {props.repositoryName}</h1>
          <div className="flex items-center gap-2 font-mono text-mono-sm text-on-surface-variant">
            <Badge tone="neutral">Base {activeBaseSha.slice(0, 7)}</Badge><span>→</span><Badge tone="secondary">Head {activeHeadSha.slice(0, 7)}</Badge>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setSwapped((s) => !s)}><ArrowLeftRight className="w-4 h-4" aria-hidden="true" />Swap commits</Button>
          <Link href={`/repositories/${props.repositoryId}`} className="text-label-md text-secondary hover:underline">Back to repository</Link>
        </div>
      </div>
      {diffError ? <Alert tone="warning">{diffError}</Alert> : null}
      {diff && !diff.compatible ? <Alert tone="error"><strong>Snapshots are incompatible ({diff.incompatibleReason}):</strong> Reanalyze the older commit with the current extractor/config version to compare accurately.</Alert> : null}
      {diff && diff.compatible ? <ComparisonSummaryStrip diff={diff} /> : null}
      <DiagramsWorkspace analysisSnapshotId={activeHeadId} compareSnapshotId={activeBaseId} availabilities={compareAvailabilities} graphNodes={props.headNodes} graphEdges={props.headEdges} />
    </div>
  );
}
