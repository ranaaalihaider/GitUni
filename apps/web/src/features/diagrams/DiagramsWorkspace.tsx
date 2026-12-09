"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DiagramDefinitionV1, DiagramOptions, DiagramType, GraphEdgeRecord, GraphNodeRecord } from "@gituni/contracts";
import { Alert, Badge, Card } from "@/components/ui/Primitives";
import { DIAGRAM_LABELS } from "@/lib/diagrams/types";
import type { DiagramAvailability } from "@/lib/diagrams/availability";
import { NodeInspectorDrawer } from "@/features/graph/NodeInspectorDrawer";
import { EdgeInspectorDrawer } from "@/features/graph/EdgeInspectorDrawer";
import { EvidenceModal, type EvidenceRequest } from "@/features/analysis/EvidenceModal";
import { DiagramCanvas, type DiagramCanvasHandle } from "./DiagramCanvas";
import { MermaidDiagramCanvas, type MermaidCanvasHandle } from "./MermaidDiagramCanvas";
import { DiagramControlsBar, type DiagramRendererMode } from "./DiagramControlsBar";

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

const DIAGRAM_CATEGORIES: ReadonlyArray<{
  readonly id: string;
  readonly label: string;
  readonly types: readonly DiagramType[];
}> = [
  { id: "structure", label: "Structure & Routing", types: ["folder_structure", "route_structure", "component_module", "component_composition"] },
  { id: "dependencies", label: "Dependencies & Coupling", types: ["dependency", "circular_dependency", "external_packages", "type_contracts", "module_instability"] },
  { id: "architecture", label: "Architecture & Flows", types: ["layered_architecture", "server_client_boundary", "api_data_flow", "api_request_sequence", "state_hook_flow"] },
  { id: "code_data", label: "Code & Data Models", types: ["class", "call", "er"] },
];

function findCategoryForType(type: DiagramType): string {
  return DIAGRAM_CATEGORIES.find((c) => c.types.includes(type))?.id ?? "architecture";
}

function DiagramQuickDropdown({ active, availByType, onPick }: { readonly active: DiagramType; readonly availByType: ReadonlyMap<DiagramType, DiagramAvailability>; readonly onPick: (t: DiagramType) => void }) {
  return (
    <select aria-label="Jump to any diagram" value={active} onChange={(e) => onPick(e.target.value as DiagramType)} className="h-8 px-2.5 rounded border border-outline-variant bg-surface font-mono text-xs text-on-surface min-w-[240px]">
      {DIAGRAM_CATEGORIES.map((cat) => (
        <optgroup key={cat.id} label={cat.label}>
          {cat.types.map((t) => {
            const m = DIAGRAM_LABELS[t];
            const st = availByType.get(t)?.status;
            const tag = st === "available" ? "" : st === "needs_input" ? " [Pick file]" : " [N/A]";
            return <option key={t} value={t}>{m.code} — {m.title}{tag}</option>;
          })}
        </optgroup>
      ))}
    </select>
  );
}

function DiagramCategorySelector({ availabilities, active, onSelect }: { readonly availabilities: readonly DiagramAvailability[]; readonly active: DiagramType; readonly onSelect: (t: DiagramType) => void }) {
  const [selectedCat, setSelectedCat] = useState<string>(() => findCategoryForType(active));
  const availByType = useMemo(() => new Map(availabilities.map((a) => [a.diagramType, a])), [availabilities]);
  const activeCat = DIAGRAM_CATEGORIES.find((c) => c.id === selectedCat) ?? DIAGRAM_CATEGORIES[0]!;
  const activeMeta = DIAGRAM_LABELS[active];

  function handleCategoryClick(catId: string) {
    setSelectedCat(catId);
    const cat = DIAGRAM_CATEGORIES.find((c) => c.id === catId);
    if (cat && !cat.types.includes(active)) {
      const firstReady = cat.types.find((t) => availByType.get(t)?.status === "available") ?? cat.types[0];
      if (firstReady) onSelect(firstReady);
    }
  }

  return (
    <section aria-label="Diagram category and view selector" className="rounded-md border border-outline-variant bg-surface-container-lowest shadow-card overflow-hidden">
      <div className="px-4 py-2.5 bg-surface-container border-b border-outline-variant flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
          {DIAGRAM_CATEGORIES.map((cat) => {
            const isCat = cat.id === activeCat.id;
            const readyCount = cat.types.filter((t) => availByType.get(t)?.status === "available").length;
            return (
              <button key={cat.id} type="button" onClick={() => handleCategoryClick(cat.id)} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded transition-colors ${isCat ? "bg-primary text-on-primary shadow-btn-primary font-semibold" : "border border-outline-variant bg-surface text-on-surface-variant hover:text-on-surface hover:border-primary/50"}`}>
                <span className="font-sans">{cat.label}</span>
                <span className={`px-1.5 py-0.2 rounded text-[10px] tabular-nums ${isCat ? "bg-on-primary/15 text-on-primary" : "bg-surface-container-high text-on-surface-variant"}`}>{readyCount}/{cat.types.length}</span>
              </button>
            );
          })}
        </div>
        <DiagramQuickDropdown active={active} availByType={availByType} onPick={(next) => { setSelectedCat(findCategoryForType(next)); onSelect(next); }} />
      </div>
      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {activeCat.types.map((t) => {
            const m = DIAGRAM_LABELS[t];
            const st = availByType.get(t)?.status ?? "unavailable";
            const dot = st === "available" ? "bg-success" : st === "needs_input" ? "bg-warning" : "bg-on-surface-variant/40";
            return (
              <button key={t} type="button" onClick={() => onSelect(t)} title={m.subtitle} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-mono text-xs transition-all ${t === active ? "bg-primary-container text-on-primary-container border border-primary/45 font-semibold" : "border border-outline-variant bg-surface text-on-surface-variant hover:text-on-surface hover:border-primary/40"}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${dot}`} aria-hidden="true" /><span>{m.code}</span><span className="font-sans font-medium">{m.title}</span>
              </button>
            );
          })}
        </div>
        <span className="font-mono text-[11px] text-on-surface-variant hidden xl:inline">{activeMeta.subtitle}</span>
      </div>
    </section>
  );
}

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
            <MermaidDiagramCanvas ref={props.mermaidRef} definition={def} onSelectNode={props.onNodeTap} />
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

export function DiagramsWorkspace({ analysisSnapshotId, compareSnapshotId, availabilities, graphNodes, graphEdges, initialDiagrams }: DiagramsWorkspaceProps) {
  const [rendererMode, setRendererMode] = useState<DiagramRendererMode>("mermaid");
  const [diagramType, setDiagramType] = useState<DiagramType>("layered_architecture");
  const [options, setOptions] = useState<DiagramOptions>({ detailLevel: "folder", colorMode: "layer", showTests: false, showTypeOnly: false, showExternal: false, callDepth: 2 });
  const [searchQuery, setSearchQuery] = useState("");
  const [focusHops, setFocusHops] = useState<0 | 1 | 2>(0);
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const [pathTargetId, setPathTargetId] = useState<string | null>(null);
  const [inspectedNodeId, setInspectedNodeId] = useState<string | null>(null);
  const [inspectedEdgeId, setInspectedEdgeId] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<EvidenceRequest | null>(null);
  const canvasRef = useRef<DiagramCanvasHandle | null>(null);
  const mermaidRef = useRef<MermaidCanvasHandle | null>(null);

  const { loading, error, diagramId, definition } = useDiagramFetch({ snapshotId: analysisSnapshotId, compareSnapshotId, diagramType, options, initialDiagrams });
  const patchOptions = useCallback((patch: Partial<DiagramOptions>) => setOptions((prev) => ({ ...prev, ...patch })), []);
  const handleToggleGroup = useCallback((groupId: string) => {
    setOptions((prev) => { const cur = new Set(prev.expandedGroups ?? []); if (cur.has(groupId)) cur.delete(groupId); else cur.add(groupId); return { ...prev, expandedGroups: [...cur] }; });
  }, []);
  const fileNodes = useMemo(() => graphNodes.filter((n) => n.kind === "file" && !n.is_test), [graphNodes]);
  const matchedSearchNode = useMemo(() => { const q = searchQuery.trim().toLowerCase(); return q && definition ? definition.nodes.find((n) => n.label.toLowerCase().includes(q) || n.id.toLowerCase().includes(q))?.id ?? null : null; }, [searchQuery, definition]);
  const handleExportPng = useCallback(async () => {
    if (!diagramId) return;
    const dataUrl = rendererMode === "mermaid" ? await mermaidRef.current?.exportPngDataUrl() : canvasRef.current?.exportPngDataUrl();
    if (!dataUrl) return;
    void fetch(`/api/diagrams/${diagramId}/export?format=png`);
    const a = document.createElement("a"); a.href = dataUrl; a.download = `gituni-${diagramType}.png`; a.click();
  }, [diagramId, diagramType, rendererMode]);

  return (
    <div className="space-y-4">
      <DiagramCategorySelector availabilities={availabilities} active={diagramType} onSelect={(t) => { setDiagramType(t); setFocusNodeId(null); setPathTargetId(null); }} />
      <div className="space-y-3 min-w-0">
        <DiagramControlsBar rendererMode={rendererMode} onRendererMode={setRendererMode} options={options} onOptionsChange={patchOptions} searchQuery={searchQuery} onSearchQuery={setSearchQuery} focusHops={focusHops} onFocusHops={setFocusHops} diagramId={diagramId} canExport={definition?.status === "available" && definition.result === "has_content"} onExportPng={() => { void handleExportPng(); }} />
        {diagramType === "call" ? <CallStartPicker fileNodes={fileNodes} options={options} onChange={patchOptions} /> : null}
        <DiagramStageBody rendererMode={rendererMode} loading={loading} error={error} definition={definition} canvasRef={canvasRef} mermaidRef={mermaidRef} focusNodeId={matchedSearchNode ?? focusNodeId} focusHops={focusHops} pathTargetId={pathTargetId} onNodeTap={(id, sids) => { if (focusNodeId && focusHops === 0 && id !== focusNodeId) setPathTargetId(id); else { setFocusNodeId(id); setPathTargetId(null); } if (sids[0]) setInspectedNodeId(sids[0]); }} onEdgeTap={(_id, uids) => { if (uids[0]) setInspectedEdgeId(uids[0]); }} onToggleGroup={handleToggleGroup} />
      </div>
      <NodeInspectorDrawer node={graphNodes.find((n) => n.id === inspectedNodeId) ?? null} edges={graphEdges} onClose={() => setInspectedNodeId(null)} onSelectEdge={(e) => { setInspectedNodeId(null); setInspectedEdgeId(e.id); }} onOpenEvidence={setEvidence} />
      <EdgeInspectorDrawer edge={graphEdges.find((e) => e.id === inspectedEdgeId) ?? null} onClose={() => setInspectedEdgeId(null)} onOpenEvidence={setEvidence} />
      <EvidenceModal snapshotId={analysisSnapshotId} request={evidence} onClose={() => setEvidence(null)} />
    </div>
  );
}
