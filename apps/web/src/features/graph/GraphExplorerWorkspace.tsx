"use client";

import { useCallback, useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { GraphCycleRecord, GraphEdgeRecord, GraphNodeRecord, GraphSnapshotRecord, GraphUnresolvedRecord } from "@gituni/contracts";
import { Badge, Card } from "@/components/ui/Primitives";
import { EvidenceModal, type EvidenceRequest } from "@/features/analysis/EvidenceModal";
import { GraphCanvas } from "./GraphCanvas";
import { LAYER_COLORS } from "./layout-and-styles";
import { NodeInspectorDrawer } from "./NodeInspectorDrawer";
import { EdgeInspectorDrawer } from "./EdgeInspectorDrawer";

export interface GraphExplorerWorkspaceProps {
  readonly analysisSnapshotId: string;
  readonly graphSnapshot: GraphSnapshotRecord;
  readonly nodes: readonly GraphNodeRecord[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly unresolved: readonly GraphUnresolvedRecord[];
  readonly cycles: readonly GraphCycleRecord[];
}

function GraphKpiBar({ snapshot, cyclesCount }: { readonly snapshot: GraphSnapshotRecord; readonly cyclesCount: number }) {
  const rv = snapshot.repo_vector;
  const violTotal = rv.violation_total ?? 0;
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 items-stretch">
      <Card interactive className="p-3.5"><div className="text-label-sm uppercase tracking-wider text-on-surface-variant">Nodes</div><div className="font-headline text-headline-md text-primary tabular-nums mt-0.5">{snapshot.node_count}</div></Card>
      <Card interactive className="p-3.5"><div className="text-label-sm uppercase tracking-wider text-on-surface-variant">Edges</div><div className="font-headline text-headline-md text-secondary tabular-nums mt-0.5">{snapshot.edge_count}</div></Card>
      <div className="p-3.5 rounded-lg bg-error text-on-error shadow-card"><div className="text-label-sm uppercase tracking-wider text-on-error">Violations</div><div className="font-headline text-headline-md tabular-nums mt-0.5">{violTotal}</div></div>
      <div className="p-3.5 rounded-lg bg-warning text-on-warning shadow-card"><div className="text-label-sm uppercase tracking-wider text-on-warning">Runtime Cycles</div><div className="font-headline text-headline-md tabular-nums mt-0.5">{cyclesCount}</div></div>
      <Card interactive className="p-3.5"><div className="text-label-sm uppercase tracking-wider text-on-surface-variant">Unresolved</div><div className="font-headline text-headline-md text-tertiary tabular-nums mt-0.5">{snapshot.unresolved_count}</div></Card>
      <Card interactive className="p-3.5"><div className="text-label-sm uppercase tracking-wider text-on-surface-variant">Graph Hash</div><div className="font-mono text-mono-sm text-on-surface truncate mt-1.5" title={snapshot.graph_hash}>{snapshot.graph_hash.slice(0, 12)}</div></Card>
    </div>
  );
}

function GraphFilterBar(props: {
  readonly query: string;
  readonly onQuery: (v: string) => void;
  readonly layer: string;
  readonly onLayer: (v: string) => void;
  readonly violationsOnly: boolean;
  readonly onViolationsOnly: (v: boolean) => void;
  readonly showExternal: boolean;
  readonly onShowExternal: (v: boolean) => void;
  readonly shownNodes: number;
  readonly shownEdges: number;
}) {
  return (
    <Card className="p-3.5 flex flex-wrap items-center gap-3 bg-surface/50">
      <div className="relative flex-1 min-w-[200px]">
        <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
        <input type="search" value={props.query} onChange={(e) => props.onQuery(e.target.value)} placeholder="Search nodes by path or label…" aria-label="Search graph nodes" className="w-full h-9 pl-9 pr-3 rounded bg-surface-container-lowest border border-outline-variant text-body-sm" />
      </div>
      <select aria-label="Filter by layer" value={props.layer} onChange={(e) => props.onLayer(e.target.value)} className="h-9 px-2.5 rounded bg-surface-container-lowest border border-outline-variant text-body-sm">
        <option value="all">All layers</option>
        {Object.keys(LAYER_COLORS).map((l) => <option key={l} value={l}>{l}</option>)}
      </select>
      <label className="inline-flex items-center gap-1.5 text-body-sm text-on-surface-variant cursor-pointer">
        <input type="checkbox" checked={props.violationsOnly} onChange={(e) => props.onViolationsOnly(e.target.checked)} />
        Violations only
      </label>
      <label className="inline-flex items-center gap-1.5 text-body-sm text-on-surface-variant cursor-pointer">
        <input type="checkbox" checked={props.showExternal} onChange={(e) => props.onShowExternal(e.target.checked)} />
        External &amp; DB nodes
      </label>
      <span className="text-label-sm font-mono text-on-surface-variant ml-auto">{props.shownNodes} nodes · {props.shownEdges} edges</span>
    </Card>
  );
}

function UnresolvedTable({ items }: { readonly items: readonly GraphUnresolvedRecord[] }) {
  if (items.length === 0) return null;
  return (
    <Card className="p-4 space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="font-title text-title-sm text-on-surface">Unresolved Relationship Candidates ({items.length})</h3>
        <Badge tone="neutral">Excluded from verified graph</Badge>
      </div>
      <div className="overflow-x-auto max-h-60 overflow-y-auto">
        <table className="w-full text-left text-body-sm border-collapse">
          <thead className="bg-surface border-b border-outline-variant text-label-sm text-on-surface-variant">
            <tr><th className="px-3 py-2">Location</th><th className="px-3 py-2">Kind</th><th className="px-3 py-2">Expression</th><th className="px-3 py-2">Reason</th></tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {items.map((u) => (
              <tr key={u.id}>
                <td className="px-3 py-2 font-mono text-mono-sm">{u.file}:{u.line}</td>
                <td className="px-3 py-2"><Badge tone="warning">{u.kind}</Badge></td>
                <td className="px-3 py-2 font-mono text-mono-sm">{u.expression_text}</td>
                <td className="px-3 py-2 text-on-surface-variant">{u.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function GraphExplorerWorkspace(props: GraphExplorerWorkspaceProps) {
  const [query, setQuery] = useState("");
  const [layer, setLayer] = useState("all");
  const [violationsOnly, setViolationsOnly] = useState(false);
  const [showExternal, setShowExternal] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<EvidenceRequest | null>(null);

  const visibleNodes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return props.nodes.filter((n) => {
      if (!showExternal && n.kind !== "file") return false;
      if (layer !== "all" && n.layer !== layer) return false;
      if (violationsOnly && n.violation_count === 0) return false;
      return !q || n.path.toLowerCase().includes(q) || n.label.toLowerCase().includes(q);
    });
  }, [props.nodes, query, layer, violationsOnly, showExternal]);

  const visibleEdges = useMemo(() => {
    const ids = new Set(visibleNodes.map((n) => n.id));
    return props.edges.filter((e) => !e.meta.factual_barrel_hop && ids.has(e.source_id) && ids.has(e.target_id) && (!violationsOnly || e.is_violation));
  }, [props.edges, visibleNodes, violationsOnly]);

  const selectedNode = useMemo(() => props.nodes.find((n) => n.id === selectedNodeId) ?? null, [props.nodes, selectedNodeId]);
  const selectedEdge = useMemo(() => props.edges.find((e) => e.id === selectedEdgeId) ?? null, [props.edges, selectedEdgeId]);
  const handleSelectNode = useCallback((id: string) => { setSelectedEdgeId(null); setSelectedNodeId(id); }, []);
  const handleSelectEdge = useCallback((id: string) => { setSelectedNodeId(null); setSelectedEdgeId(id); }, []);

  return (
    <div className="space-y-4">
      <GraphKpiBar snapshot={props.graphSnapshot} cyclesCount={props.cycles.length} />
      <GraphFilterBar query={query} onQuery={setQuery} layer={layer} onLayer={setLayer} violationsOnly={violationsOnly} onViolationsOnly={setViolationsOnly} showExternal={showExternal} onShowExternal={setShowExternal} shownNodes={visibleNodes.length} shownEdges={visibleEdges.length} />
      <div className="flex flex-wrap items-center gap-3 text-label-sm text-on-surface-variant">
        {Object.entries(LAYER_COLORS).map(([l, hex]) => (
          <span key={l} className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: hex }} />{l}</span>
        ))}
      </div>
      <GraphCanvas nodes={visibleNodes} edges={visibleEdges} onSelectNode={handleSelectNode} onSelectEdge={handleSelectEdge} />
      <UnresolvedTable items={props.unresolved} />
      <NodeInspectorDrawer node={selectedNode} edges={props.edges} onClose={() => setSelectedNodeId(null)} onSelectEdge={(e) => handleSelectEdge(e.id)} onOpenEvidence={setEvidence} />
      <EdgeInspectorDrawer edge={selectedEdge} onClose={() => setSelectedEdgeId(null)} onOpenEvidence={setEvidence} />
      <EvidenceModal snapshotId={props.analysisSnapshotId} request={evidence} onClose={() => setEvidence(null)} />
    </div>
  );
}
