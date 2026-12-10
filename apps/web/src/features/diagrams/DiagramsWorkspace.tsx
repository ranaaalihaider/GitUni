"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DiagramDefinitionV1, DiagramEdge, DiagramOptions, DiagramType, GraphEdgeRecord, GraphEdgeType, GraphNodeRecord } from "@gituni/contracts";
import { Alert, Badge, Card } from "@/components/ui/Primitives";
import type { DiagramAvailability } from "@/lib/diagrams/availability";
import { NodeInspectorDrawer } from "@/features/graph/NodeInspectorDrawer";
import { EdgeInspectorDrawer } from "@/features/graph/EdgeInspectorDrawer";
import { EvidenceModal, type EvidenceRequest } from "@/features/analysis/EvidenceModal";
import { DiagramCanvas, type DiagramCanvasHandle } from "./DiagramCanvas";
import { MermaidDiagramCanvas, type MermaidCanvasHandle } from "./MermaidDiagramCanvas";
import { GitDiagramCanvas, type GitDiagramCanvasHandle } from "./GitDiagramCanvas";
import { DiagramControlsBar, type DiagramRendererMode, type WorkspaceDiagramChoice } from "./DiagramControlsBar";
import { triggerBlobDownload } from "./export-hd";

export interface CachedDiagramPayload {
  readonly id: string;
  readonly definition: DiagramDefinitionV1;
}

export interface DiagramsWorkspaceProps {
  readonly analysisSnapshotId: string;
  readonly compareSnapshotId?: string | null;
  readonly availabilities: readonly DiagramAvailability[];
  readonly graphNodes: readonly GraphNodeRecord[];
  readonly graphEdges: readonly GraphEdgeRecord[];
  readonly initialDiagrams?: Readonly<Record<string, CachedDiagramPayload>>;
}

const DEFAULT_OPTS_KEY = JSON.stringify({ detailLevel: "folder", colorMode: "layer", showTests: false, showTypeOnly: false, showExternal: false, callDepth: 2 });

function DiagramExtras({ def }: { readonly def: DiagramDefinitionV1 }) {
  return (
    <div className="space-y-3">
      {def.legend.items.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3 text-label-sm text-on-surface-variant">
          {def.legend.items.map((item) => (
            <span key={`${item.kind}-${item.label}`} className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: item.value }} />{item.label}
            </span>
          ))}
        </div>
      ) : null}
      {def.panels.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {def.panels.map((p) => (
            <Card key={p.id} className="p-3.5 space-y-1">
              <div className="flex items-center justify-between"><span className="font-title text-title-sm">{p.title}</span>{p.through_barrel ? <Badge tone="warning">barrel</Badge> : null}</div>
              <p className="font-mono text-mono-sm text-on-surface-variant break-all">{p.cycle_path.join(" → ")}</p>
            </Card>
          ))}
        </div>
      ) : null}
      {def.unresolved.length > 0 ? (
        <Card className="p-3.5 space-y-2">
          <div className="flex items-center justify-between"><h3 className="text-label-md font-semibold">Unresolved Candidates ({def.unresolved.length})</h3><Badge tone="neutral">Not drawn as edges</Badge></div>
          <ul className="divide-y divide-outline-variant text-body-sm">
            {def.unresolved.slice(0, 15).map((u) => (
              <li key={u.id} className="py-1.5 flex flex-wrap justify-between gap-2"><span className="font-mono">{u.file}:{u.line} — {u.expression_text}</span><span className="text-on-surface-variant">{u.reason}</span></li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}

function useDiagramFetch(params: {
  readonly snapshotId: string;
  readonly compareSnapshotId?: string | null;
  readonly diagramType: DiagramType;
  readonly options: DiagramOptions;
  readonly initialDiagrams?: Readonly<Record<string, CachedDiagramPayload>>;
}) {
  const { snapshotId, compareSnapshotId, diagramType, options, initialDiagrams } = params;
  const cacheRef = useRef<Map<string, CachedDiagramPayload>>(new Map());
  const cacheKey = `${snapshotId}::${compareSnapshotId ?? ""}::${diagramType}::${JSON.stringify(options)}`;
  const seeded = !compareSnapshotId && JSON.stringify(options) === DEFAULT_OPTS_KEY ? initialDiagrams?.[diagramType] : undefined;
  const cachedEntry = cacheRef.current.get(cacheKey) ?? seeded ?? null;

  const [loading, setLoading] = useState(!cachedEntry);
  const [error, setError] = useState<string | null>(null);
  const [diagramId, setDiagramId] = useState<string | null>(cachedEntry?.id ?? null);
  const [definition, setDefinition] = useState<DiagramDefinitionV1 | null>(cachedEntry?.definition ?? null);

  useEffect(() => {
    const hit = cacheRef.current.get(cacheKey) ?? (!compareSnapshotId && JSON.stringify(options) === DEFAULT_OPTS_KEY ? initialDiagrams?.[diagramType] : undefined);
    if (hit) {
      cacheRef.current.set(cacheKey, hit);
      setDiagramId(hit.id); setDefinition(hit.definition); setError(null); setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true); setError(null);
    fetch("/api/diagrams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snapshotId, compareSnapshotId: compareSnapshotId ?? null, diagramType, options }),
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as { id?: string; definition?: DiagramDefinitionV1; message?: string };
        if (cancelled) return;
        if (!res.ok || !body.definition) setError(body.message ?? "Diagram generation failed.");
        else {
          const entry = { id: body.id ?? "", definition: body.definition };
          cacheRef.current.set(cacheKey, entry);
          setDiagramId(body.id ?? null); setDefinition(body.definition);
        }
      })
      .catch(() => { if (!cancelled) setError("Network error while generating diagram."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [cacheKey, snapshotId, compareSnapshotId, diagramType, options, initialDiagrams]);

  return { loading, error, diagramId, definition };
}

function resolveInspectedEdge(clicked: DiagramEdge | null, graphEdges: readonly GraphEdgeRecord[]): GraphEdgeRecord | null {
  if (!clicked) return null;
  const edgeMap = new Map(graphEdges.map((e) => [e.id, e]));
  const matched = clicked.underlying_edge_ids.map((id) => edgeMap.get(id)).filter((e): e is GraphEdgeRecord => Boolean(e));
  if (matched.length === 1) return matched[0]!;
  if (matched.length > 1) {
    const first = matched[0]!;
    const mergedEv = matched.flatMap((m) => m.evidence).slice(0, 30);
    const violEdge = matched.find((m) => m.is_violation) ?? first;
    return {
      ...violEdge,
      source_id: clicked.source,
      target_id: clicked.target,
      weight: clicked.weight,
      evidence: mergedEv,
    };
  }
  const ev = Array.isArray(clicked.attrs.evidence) ? (clicked.attrs.evidence as Array<{ readonly file: string; readonly line: number }>) : [];
  return {
    id: clicked.id, source_id: clicked.source, target_id: clicked.target, type: (clicked.kind as GraphEdgeType) || "imports_runtime",
    weight: clicked.weight, is_type_only: false, is_dynamic: false, via_barrel: false, crosses_folder: true, crosses_feature: false,
    crosses_server_client: false, is_violation: clicked.attrs.is_violation, violation_type: clicked.attrs.is_violation ? clicked.kind : null,
    severity: clicked.attrs.severity, violation_reason: clicked.attrs.reason, is_estimated: false, evidence: ev, meta: {},
  };
}

function DiagramStageBody(props: {
  readonly rendererMode: DiagramRendererMode;
  readonly loading: boolean;
  readonly error: string | null;
  readonly definition: DiagramDefinitionV1 | null;
  readonly canvasRef: React.RefObject<DiagramCanvasHandle | null>;
  readonly mermaidRef: React.RefObject<MermaidCanvasHandle | null>;
  readonly focusNodeId: string | null;
  readonly focusHops: 0 | 1 | 2;
  readonly pathTargetId: string | null;
  readonly onNodeTap: (id: string, sids: readonly string[]) => void;
  readonly onEdgeTap: (id: string, uids: readonly string[]) => void;
  readonly onMermaidEdgeTap: (edge: DiagramEdge) => void;
  readonly onToggleGroup: (gid: string) => void;
}) {
  if (props.loading) return <Card className="p-10 text-center text-on-surface-variant">Generating deterministic diagram…</Card>;
  if (props.error) return <Alert tone="error">{props.error}</Alert>;
  if (!props.definition) return null;
  const def = props.definition;
  return (
    <>
      {def.metadata.estimated ? <Alert tone="warning"><strong>≈ Estimated:</strong> {def.metadata.estimated_reasons.join(" ")}</Alert> : null}
      {def.notes.length > 0 ? <div className="flex flex-wrap gap-2">{def.notes.map((n, i) => <Badge key={i} tone="neutral">{n.text}</Badge>)}</div> : null}
      {def.status !== "available" ? (
        <Card className="p-8 text-center space-y-2"><Badge tone="warning">{def.status}</Badge><p className="text-body-md text-on-surface-variant">{def.unavailable?.reason ?? def.notes[0]?.text ?? "Diagram not available."}</p></Card>
      ) : def.result === "none_found" ? (
        <Card className="p-8 text-center text-body-md text-on-surface-variant">{def.notes[0]?.text ?? "No matching structures found for this diagram."}</Card>
      ) : (
        <>
          {props.rendererMode === "mermaid" ? (
            <MermaidDiagramCanvas ref={props.mermaidRef} definition={def} onSelectNode={props.onNodeTap} onSelectEdge={props.onMermaidEdgeTap} />
          ) : (
            <DiagramCanvas ref={props.canvasRef} definition={def} focusNodeId={props.focusNodeId} focusHops={props.focusHops} pathTargetId={props.pathTargetId} onSelectNode={props.onNodeTap} onSelectEdge={props.onEdgeTap} onToggleGroup={props.onToggleGroup} />
          )}
          <DiagramExtras def={def} />
        </>
      )}
    </>
  );
}

function CallStartPicker(props: { readonly fileNodes: readonly GraphNodeRecord[]; readonly options: DiagramOptions; readonly onChange: (p: Partial<DiagramOptions>) => void }) {
  return (
    <Card className="p-3 flex flex-wrap items-center gap-3">
      <select aria-label="Call diagram start file" value={props.options.startNodeId ?? ""} onChange={(e) => props.onChange({ startNodeId: e.target.value || null })} className="h-8 px-2 rounded border border-outline-variant bg-surface-container-lowest font-mono text-mono-sm flex-1">
        <option value="">Select start file…</option>
        {props.fileNodes.map((n) => <option key={n.id} value={n.id}>{n.path}</option>)}
      </select>
      <select aria-label="Call depth" value={props.options.callDepth ?? 2} onChange={(e) => props.onChange({ callDepth: Number(e.target.value) })} className="h-8 px-2 rounded border border-outline-variant bg-surface-container-lowest text-body-sm">
        {[1, 2, 3, 4].map((d) => <option key={d} value={d}>Depth {d}</option>)}
      </select>
    </Card>
  );
}

function useDiagramExport(params: {
  readonly diagramId: string | null;
  readonly activeChoice: WorkspaceDiagramChoice;
  readonly rendererMode: DiagramRendererMode;
  readonly gitDiagramRef: React.RefObject<GitDiagramCanvasHandle | null>;
  readonly mermaidRef: React.RefObject<MermaidCanvasHandle | null>;
  readonly canvasRef: React.RefObject<DiagramCanvasHandle | null>;
}) {
  const { diagramId, activeChoice, rendererMode, gitDiagramRef, mermaidRef, canvasRef } = params;
  const handleExportSvg = useCallback(() => {
    if (activeChoice === "gitdiagram_system") {
      const svgText = gitDiagramRef.current?.exportSvgString();
      if (svgText) triggerBlobDownload(new Blob([svgText], { type: "image/svg+xml;charset=utf-8" }), "gituni-gitdiagram-system.svg");
      return;
    }
    if (!diagramId) return;
    if (rendererMode === "mermaid") {
      const svgText = mermaidRef.current?.exportSvgString();
      if (svgText) {
        void fetch(`/api/diagrams/${diagramId}/export?format=svg`);
        triggerBlobDownload(new Blob([svgText], { type: "image/svg+xml;charset=utf-8" }), `gituni-${activeChoice}.svg`);
        return;
      }
    }
    window.location.href = `/api/diagrams/${diagramId}/export?format=svg`;
  }, [diagramId, activeChoice, rendererMode, gitDiagramRef, mermaidRef]);

  const handleExportPng = useCallback(async () => {
    if (activeChoice === "gitdiagram_system") {
      const blob = await gitDiagramRef.current?.exportPngBlob();
      if (blob) triggerBlobDownload(blob, "gituni-gitdiagram-system-hd.png");
      return;
    }
    if (!diagramId) return;
    if (rendererMode === "mermaid") {
      const blob = await mermaidRef.current?.exportPngBlob();
      if (!blob) return;
      void fetch(`/api/diagrams/${diagramId}/export?format=png`);
      triggerBlobDownload(blob, `gituni-${activeChoice}-hd.png`);
      return;
    }
    const dataUrl = canvasRef.current?.exportPngDataUrl();
    if (!dataUrl) return;
    void fetch(`/api/diagrams/${diagramId}/export?format=png`);
    const a = document.createElement("a"); a.href = dataUrl; a.download = `gituni-${activeChoice}-hd.png`; a.click();
  }, [diagramId, activeChoice, rendererMode, gitDiagramRef, mermaidRef, canvasRef]);

  return { handleExportSvg, handleExportPng };
}

export function DiagramsWorkspace({ analysisSnapshotId, compareSnapshotId, availabilities, graphNodes, graphEdges, initialDiagrams }: DiagramsWorkspaceProps) {
  const [rendererMode, setRendererMode] = useState<DiagramRendererMode>("mermaid");
  const [activeChoice, setActiveChoice] = useState<WorkspaceDiagramChoice>("gitdiagram_system");
  const [options, setOptions] = useState<DiagramOptions>({ detailLevel: "folder", colorMode: "layer", showTests: false, showTypeOnly: false, showExternal: false, callDepth: 2 });
  const [searchQuery, setSearchQuery] = useState("");
  const [focusHops, setFocusHops] = useState<0 | 1 | 2>(0);
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const [pathTargetId, setPathTargetId] = useState<string | null>(null);
  const [inspectedNodeId, setInspectedNodeId] = useState<string | null>(null);
  const [inspectedEdge, setInspectedEdge] = useState<GraphEdgeRecord | null>(null);
  const [evidence, setEvidence] = useState<EvidenceRequest | null>(null);
  const canvasRef = useRef<DiagramCanvasHandle | null>(null);
  const mermaidRef = useRef<MermaidCanvasHandle | null>(null);
  const gitDiagramRef = useRef<GitDiagramCanvasHandle | null>(null);

  const diagramType: DiagramType = activeChoice === "gitdiagram_system" ? "layered_architecture" : activeChoice;
  const { loading, error, diagramId, definition } = useDiagramFetch({ snapshotId: analysisSnapshotId, compareSnapshotId, diagramType, options, initialDiagrams });
  const patchOptions = useCallback((patch: Partial<DiagramOptions>) => setOptions((prev) => ({ ...prev, ...patch })), []);
  const handleToggleGroup = useCallback((groupId: string) => {
    setOptions((prev) => { const cur = new Set(prev.expandedGroups ?? []); if (cur.has(groupId)) cur.delete(groupId); else cur.add(groupId); return { ...prev, expandedGroups: [...cur] }; });
  }, []);
  const fileNodes = useMemo(() => graphNodes.filter((n) => n.kind === "file" && !n.is_test), [graphNodes]);
  const matchedSearchNode = useMemo(() => { const q = searchQuery.trim().toLowerCase(); return q && definition ? definition.nodes.find((n) => n.label.toLowerCase().includes(q) || n.id.toLowerCase().includes(q))?.id ?? null : null; }, [searchQuery, definition]);
  const { handleExportSvg, handleExportPng } = useDiagramExport({ diagramId, activeChoice, rendererMode, gitDiagramRef, mermaidRef, canvasRef });

  return (
    <div className="space-y-3">
      <DiagramControlsBar snapshotId={analysisSnapshotId} availabilities={availabilities} activeType={activeChoice} onSelectType={(t) => { setActiveChoice(t); setFocusNodeId(null); setPathTargetId(null); }} rendererMode={rendererMode} onRendererMode={setRendererMode} options={options} onOptionsChange={patchOptions} searchQuery={searchQuery} onSearchQuery={setSearchQuery} focusHops={focusHops} onFocusHops={setFocusHops} diagramId={activeChoice === "gitdiagram_system" ? null : diagramId} canExport={activeChoice === "gitdiagram_system" || (definition?.status === "available" && definition.result === "has_content")} onExportSvg={handleExportSvg} onExportPng={() => { void handleExportPng(); }} />
      {activeChoice === "gitdiagram_system" ? (
        <GitDiagramCanvas ref={gitDiagramRef} snapshotId={analysisSnapshotId} onOpenFile={(path) => setEvidence({ path, startLine: 1, endLine: 60, title: path })} />
      ) : (
        <>
          {activeChoice === "call" ? <CallStartPicker fileNodes={fileNodes} options={options} onChange={patchOptions} /> : null}
          <DiagramStageBody rendererMode={rendererMode} loading={loading} error={error} definition={definition} canvasRef={canvasRef} mermaidRef={mermaidRef} focusNodeId={matchedSearchNode ?? focusNodeId} focusHops={focusHops} pathTargetId={pathTargetId} onNodeTap={(id, sids) => { if (focusNodeId && focusHops === 0 && id !== focusNodeId) setPathTargetId(id); else { setFocusNodeId(id); setPathTargetId(null); } if (sids[0]) setInspectedNodeId(sids[0]); }} onEdgeTap={(_id, uids) => { const hit = graphEdges.find((e) => e.id === uids[0]) ?? null; if (hit) setInspectedEdge(hit); }} onMermaidEdgeTap={(de) => { setInspectedEdge(resolveInspectedEdge(de, graphEdges)); }} onToggleGroup={handleToggleGroup} />
        </>
      )}
      <NodeInspectorDrawer node={graphNodes.find((n) => n.id === inspectedNodeId) ?? null} edges={graphEdges} onClose={() => setInspectedNodeId(null)} onSelectEdge={(e) => { setInspectedNodeId(null); setInspectedEdge(e); }} onOpenEvidence={setEvidence} />
      <EdgeInspectorDrawer edge={inspectedEdge} onClose={() => setInspectedEdge(null)} onOpenEvidence={setEvidence} />
      <EvidenceModal snapshotId={analysisSnapshotId} request={evidence} onClose={() => setEvidence(null)} />
    </div>
  );
}
