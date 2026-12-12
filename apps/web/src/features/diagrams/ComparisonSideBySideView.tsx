"use client";

import { useEffect, useState } from "react";
import type { DiagramDefinitionV1, DiagramDetailLevel, DiagramEdge, DiagramOptions, DiagramType, GraphEdgeRecord, GraphNodeRecord } from "@gituni/contracts";
import { Alert, Badge, Card } from "@/components/ui/Primitives";
import type { DiagramAvailability } from "@/lib/diagrams/availability";
import { DIAGRAM_LABELS } from "@/lib/diagrams/types";
import { NodeInspectorDrawer } from "@/components/shared/NodeInspectorDrawer";
import { EdgeInspectorDrawer } from "@/components/shared/EdgeInspectorDrawer";
import { EvidenceModal, type EvidenceRequest } from "@/components/shared/EvidenceModal";
import { MermaidDiagramCanvas } from "./MermaidDiagramCanvas";
import { GitDiagramCanvas } from "./GitDiagramCanvas";
import { DiagramCanvas } from "./DiagramCanvas";
import type { DiagramRendererMode, WorkspaceDiagramChoice } from "./DiagramControlsBar";
import { gitDiagramEdgeToRecord, resolveInspectedDiagramEdge } from "./edge-proof-resolver";

export interface ComparisonSideBySideViewProps {
  readonly baseSnapshotId: string;
  readonly headSnapshotId: string;
  readonly baseSha: string;
  readonly headSha: string;
  readonly availabilities: readonly DiagramAvailability[];
  readonly baseNodes: readonly GraphNodeRecord[];
  readonly baseEdges: readonly GraphEdgeRecord[];
  readonly headNodes: readonly GraphNodeRecord[];
  readonly headEdges: readonly GraphEdgeRecord[];
}

function useSingleDiagramFetch(snapshotId: string, diagramType: DiagramType, options: DiagramOptions, enabled: boolean) {
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [definition, setDefinition] = useState<DiagramDefinitionV1 | null>(null);
  const optsKey = JSON.stringify(options);

  useEffect(() => {
    if (!enabled) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true); setError(null);
    fetch("/api/diagrams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snapshotId, diagramType, options: JSON.parse(optsKey) as DiagramOptions }),
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as { definition?: DiagramDefinitionV1; message?: string };
        if (cancelled) return;
        if (!res.ok || !body.definition) setError(body.message ?? "Could not load diagram.");
        else setDefinition(body.definition);
      })
      .catch(() => { if (!cancelled) setError("Network error while loading diagram."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [snapshotId, diagramType, optsKey, enabled]);

  return { loading, error, definition };
}

function SidePaneCanvas(props: {
  readonly snapshotId: string;
  readonly commitSha: string;
  readonly isGitDiagram: boolean;
  readonly rendererMode: DiagramRendererMode;
  readonly loading: boolean;
  readonly error: string | null;
  readonly definition: DiagramDefinitionV1 | null;
  readonly nodes: readonly GraphNodeRecord[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly onInspectNode: (snapshotId: string, node: GraphNodeRecord) => void;
  readonly onInspectEdge: (snapshotId: string, edge: GraphEdgeRecord) => void;
  readonly onOpenFile: (snapshotId: string, path: string) => void;
}) {
  if (props.isGitDiagram) {
    return <GitDiagramCanvas snapshotId={props.snapshotId} onOpenFile={(p) => props.onOpenFile(props.snapshotId, p)} onSelectEdge={(e) => props.onInspectEdge(props.snapshotId, gitDiagramEdgeToRecord(e))} />;
  }
  if (props.loading) return <div className="h-[620px] flex items-center justify-center text-body-sm text-on-surface-variant">Loading diagram for {props.commitSha.slice(0, 7)}…</div>;
  if (props.error) return <Alert tone="error">{props.error}</Alert>;
  if (!props.definition || props.definition.status !== "available" || props.definition.result === "none_found") {
    return <div className="h-[620px] flex items-center justify-center text-body-sm text-on-surface-variant px-6 text-center">{props.definition?.unavailable?.reason ?? props.definition?.notes[0]?.text ?? "No diagram elements found in this commit."}</div>;
  }
  const tapNode = (_id: string, sids: readonly string[]) => { const n = props.nodes.find((x) => x.id === sids[0]); if (n) props.onInspectNode(props.snapshotId, n); };
  if (props.rendererMode === "mermaid") {
    return <MermaidDiagramCanvas definition={props.definition} onSelectNode={tapNode} onSelectEdge={(de: DiagramEdge) => { const rec = resolveInspectedDiagramEdge(de, props.edges, props.nodes); if (rec) props.onInspectEdge(props.snapshotId, rec); }} />;
  }
  return <DiagramCanvas definition={props.definition} focusNodeId={null} focusHops={0} pathTargetId={null} onSelectNode={tapNode} onSelectEdge={(eid) => { const de = props.definition?.edges.find((e) => e.id === eid) ?? null; const rec = resolveInspectedDiagramEdge(de, props.edges, props.nodes); if (rec) props.onInspectEdge(props.snapshotId, rec); }} onToggleGroup={() => {}} />;
}

function SidePane(props: {
  readonly sideLabel: string;
  readonly tone: "neutral" | "secondary";
  readonly commitSha: string;
  readonly snapshotId: string;
  readonly activeChoice: WorkspaceDiagramChoice;
  readonly rendererMode: DiagramRendererMode;
  readonly options: DiagramOptions;
  readonly nodes: readonly GraphNodeRecord[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly onInspectNode: (snapshotId: string, node: GraphNodeRecord) => void;
  readonly onInspectEdge: (snapshotId: string, edge: GraphEdgeRecord) => void;
  readonly onOpenFile: (snapshotId: string, path: string) => void;
}) {
  const isGitDiagram = props.activeChoice === "gitdiagram_system";
  const dtype: DiagramType = isGitDiagram ? "layered_architecture" : props.activeChoice;
  const { loading, error, definition } = useSingleDiagramFetch(props.snapshotId, dtype, props.options, !isGitDiagram);

  return (
    <Card className="p-3.5 space-y-3 min-w-0">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline-variant">
        <div className="flex items-center gap-2 min-w-0">
          <Badge tone={props.tone}>{props.sideLabel}</Badge>
          <span className="font-mono text-mono-sm font-semibold text-on-surface">{props.commitSha.slice(0, 7)}</span>
        </div>
        <span className="text-label-sm text-on-surface-variant">
          {isGitDiagram ? "DG-00 · System Architecture" : `${DIAGRAM_LABELS[dtype].code} · ${DIAGRAM_LABELS[dtype].title}`}
        </span>
      </div>
      <SidePaneCanvas snapshotId={props.snapshotId} commitSha={props.commitSha} isGitDiagram={isGitDiagram} rendererMode={props.rendererMode} loading={loading} error={error} definition={definition} nodes={props.nodes} edges={props.edges} onInspectNode={props.onInspectNode} onInspectEdge={props.onInspectEdge} onOpenFile={props.onOpenFile} />
    </Card>
  );
}

function SideBySideControls(props: {
  readonly availabilities: readonly DiagramAvailability[];
  readonly activeChoice: WorkspaceDiagramChoice;
  readonly onChoice: (c: WorkspaceDiagramChoice) => void;
  readonly rendererMode: DiagramRendererMode;
  readonly onRendererMode: (m: DiagramRendererMode) => void;
  readonly detailLevel: DiagramDetailLevel;
  readonly onDetailLevel: (d: DiagramDetailLevel) => void;
}) {
  const isGitDiagram = props.activeChoice === "gitdiagram_system";
  return (
    <Card className="p-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
        <label htmlFor="sbs-diagram-select" className="text-label-md font-medium text-on-surface-variant">Diagram</label>
        <select
          id="sbs-diagram-select"
          value={props.activeChoice}
          onChange={(e) => props.onChoice(e.target.value as WorkspaceDiagramChoice)}
          className="h-9 px-3 rounded-lg border border-outline-variant bg-surface-container-lowest text-body-sm text-on-surface font-medium min-w-[260px]"
        >
          <option value="gitdiagram_system">DG-00 · System Architecture (GitDiagram)</option>
          {props.availabilities.filter((a) => a.diagramType !== "call").map((a) => (
            <option key={a.diagramType} value={a.diagramType}>
              {DIAGRAM_LABELS[a.diagramType].code} · {DIAGRAM_LABELS[a.diagramType].title}
            </option>
          ))}
        </select>
      </div>
      {!isGitDiagram ? (
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg bg-surface p-0.5 border border-outline-variant">
            {(["mermaid", "cytoscape"] as const).map((m) => (
              <button key={m} type="button" onClick={() => props.onRendererMode(m)} className={`px-2.5 py-1 rounded-md text-label-sm font-medium ${props.rendererMode === m ? "bg-primary text-on-primary" : "text-on-surface-variant"}`}>
                {m === "mermaid" ? "Mermaid" : "Graph"}
              </button>
            ))}
          </div>
          <select aria-label="Detail level" value={props.detailLevel} onChange={(e) => props.onDetailLevel(e.target.value as DiagramDetailLevel)} className="h-9 px-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-label-sm">
            <option value="folder">Folder summary</option>
            <option value="file">File detail</option>
          </select>
        </div>
      ) : null}
    </Card>
  );
}

export function ComparisonSideBySideView(props: ComparisonSideBySideViewProps) {
  const [activeChoice, setActiveChoice] = useState<WorkspaceDiagramChoice>("gitdiagram_system");
  const [rendererMode, setRendererMode] = useState<DiagramRendererMode>("mermaid");
  const [detailLevel, setDetailLevel] = useState<DiagramDetailLevel>("folder");
  const [inspectedNode, setInspectedNode] = useState<{ snapId: string; node: GraphNodeRecord } | null>(null);
  const [inspectedEdge, setInspectedEdge] = useState<{ snapId: string; edge: GraphEdgeRecord } | null>(null);
  const [evidence, setEvidence] = useState<{ snapId: string; req: EvidenceRequest } | null>(null);

  const options: DiagramOptions = { detailLevel, colorMode: "layer", showTests: false, showTypeOnly: false, showExternal: false, callDepth: 2 };
  const activeEdges = inspectedNode?.snapId === props.baseSnapshotId ? props.baseEdges : props.headEdges;

  return (
    <div className="space-y-4">
      <SideBySideControls availabilities={props.availabilities} activeChoice={activeChoice} onChoice={setActiveChoice} rendererMode={rendererMode} onRendererMode={setRendererMode} detailLevel={detailLevel} onDetailLevel={setDetailLevel} />
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <SidePane sideLabel="Commit 1 · Base" tone="neutral" commitSha={props.baseSha} snapshotId={props.baseSnapshotId} activeChoice={activeChoice} rendererMode={rendererMode} options={options} nodes={props.baseNodes} edges={props.baseEdges} onInspectNode={(snapId, node) => setInspectedNode({ snapId, node })} onInspectEdge={(snapId, edge) => setInspectedEdge({ snapId, edge })} onOpenFile={(snapId, path) => setEvidence({ snapId, req: { path, startLine: 1, endLine: 60, title: `${props.baseSha.slice(0, 7)} · ${path}` } })} />
        <SidePane sideLabel="Commit 2 · Head" tone="secondary" commitSha={props.headSha} snapshotId={props.headSnapshotId} activeChoice={activeChoice} rendererMode={rendererMode} options={options} nodes={props.headNodes} edges={props.headEdges} onInspectNode={(snapId, node) => setInspectedNode({ snapId, node })} onInspectEdge={(snapId, edge) => setInspectedEdge({ snapId, edge })} onOpenFile={(snapId, path) => setEvidence({ snapId, req: { path, startLine: 1, endLine: 60, title: `${props.headSha.slice(0, 7)} · ${path}` } })} />
      </div>
      <NodeInspectorDrawer node={inspectedNode?.node ?? null} edges={activeEdges} onClose={() => setInspectedNode(null)} onSelectEdge={(e) => { if (inspectedNode) { setInspectedEdge({ snapId: inspectedNode.snapId, edge: e }); setInspectedNode(null); } }} onOpenEvidence={(req) => { if (inspectedNode) setEvidence({ snapId: inspectedNode.snapId, req }); }} />
      <EdgeInspectorDrawer edge={inspectedEdge?.edge ?? null} onClose={() => setInspectedEdge(null)} onOpenEvidence={(req) => { if (inspectedEdge) setEvidence({ snapId: inspectedEdge.snapId, req }); }} />
      <EvidenceModal snapshotId={evidence?.snapId ?? props.headSnapshotId} request={evidence?.req ?? null} onClose={() => setEvidence(null)} />
    </div>
  );
}
