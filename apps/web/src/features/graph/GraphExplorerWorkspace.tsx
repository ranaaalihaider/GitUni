"use client";

import { useCallback, useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { GraphCycleRecord, GraphEdgeRecord, GraphNodeRecord, GraphSnapshotRecord, GraphUnresolvedRecord } from "@gituni/contracts";
import { Badge, Card } from "@/components/ui/Primitives";
import { EvidenceModal, type EvidenceRequest } from "@/components/shared/EvidenceModal";
import { GraphCanvas } from "./GraphCanvas";
import { LAYER_COLORS } from "./layout-and-styles";
import { NodeInspectorDrawer } from "@/components/shared/NodeInspectorDrawer";
import { EdgeInspectorDrawer } from "@/components/shared/EdgeInspectorDrawer";

export interface GraphExplorerWorkspaceProps {
  readonly analysisSnapshotId: string;
  readonly graphSnapshot: GraphSnapshotRecord;
  readonly nodes: readonly GraphNodeRecord[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly unresolved: readonly GraphUnresolvedRecord[];
  readonly cycles: readonly GraphCycleRecord[];
}

interface GraphCommandStripProps {
  readonly snapshot: GraphSnapshotRecord;
  readonly cyclesCount: number;
  readonly query: string;
  readonly onQuery: (v: string) => void;
  readonly layer: string;
  readonly onLayer: (v: string) => void;
  readonly violationsOnly: boolean;
  readonly onViolationsOnly: (v: boolean) => void;
  readonly showExternal: boolean;
  readonly onShowExternal: (v: boolean) => void;
  readonly reviews: number;
  readonly shownNodes: number;
  readonly shownEdges: number;
}

function GraphCommandStrip(props: GraphCommandStripProps) {
  const violTotal = props.snapshot.repo_vector.violation_total ?? 0;
  return (
    <section className="rounded-md border border-outline-variant bg-surface-container-lowest shadow-card overflow-hidden">
      <div className="px-4 py-2 bg-surface-container border-b border-outline-variant flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span><span className="text-on-surface-variant">NODES </span><strong className="text-on-surface tabular-nums">{props.snapshot.node_count}</strong></span>
          <span><span className="text-on-surface-variant">EDGES </span><strong className="text-on-surface tabular-nums">{props.snapshot.edge_count}</strong></span>
          <span className="px-2 py-0.5 rounded bg-error-container text-on-error-container font-semibold tabular-nums">Violations {Math.max(0, violTotal - props.reviews)}</span>
          <span className="px-2 py-0.5 rounded bg-warning-container text-on-warning-container font-semibold tabular-nums">Review {props.reviews}</span>
          <span className="px-2 py-0.5 rounded bg-warning-container text-on-warning-container font-semibold tabular-nums">Cycles {props.cyclesCount}</span>
          <span className="text-on-surface-variant">Unresolved <strong className="text-on-surface tabular-nums">{props.snapshot.unresolved_count}</strong></span>
        </div>
        <span className="text-[11px] text-on-surface-variant" title={props.snapshot.graph_hash}>hash:{props.snapshot.graph_hash.slice(0, 10)}</span>
      </div>
      <div className="px-4 py-2.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input type="search" value={props.query} onChange={(e) => props.onQuery(e.target.value)} placeholder="Filter nodes by path or label…" aria-label="Search graph nodes" className="w-full h-8 pl-8 pr-3 rounded bg-surface border border-outline-variant font-mono text-xs text-on-surface" />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" onClick={() => props.onLayer("all")} className={`px-2 py-1 rounded font-mono text-[11px] transition-colors ${props.layer === "all" ? "bg-primary text-on-primary font-semibold" : "border border-outline-variant bg-surface text-on-surface-variant hover:text-on-surface"}`}>all</button>
          {Object.entries(LAYER_COLORS).map(([l, hex]) => (
            <button key={l} type="button" onClick={() => props.onLayer(props.layer === l ? "all" : l)} className={`inline-flex items-center gap-1 px-2 py-1 rounded font-mono text-[11px] transition-colors ${props.layer === l ? "bg-primary text-on-primary font-semibold" : "border border-outline-variant bg-surface text-on-surface-variant hover:text-on-surface"}`}>
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: hex }} />{l}
            </button>
          ))}
        </div>
        <label className="inline-flex items-center gap-1.5 font-mono text-xs text-on-surface-variant cursor-pointer">
          <input type="checkbox" checked={props.violationsOnly} onChange={(e) => props.onViolationsOnly(e.target.checked)} />Flagged dependencies
        </label>
        <label className="inline-flex items-center gap-1.5 font-mono text-xs text-on-surface-variant cursor-pointer">
          <input type="checkbox" checked={props.showExternal} onChange={(e) => props.onShowExternal(e.target.checked)} />External/DB
        </label>
        <span className="font-mono text-[11px] text-on-surface-variant ml-auto tabular-nums">{props.shownNodes}n · {props.shownEdges}e</span>
      </div>
    </section>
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

  const reviews = useMemo(() => props.edges.filter(e => e.is_violation && e.is_estimated).length, [props.edges]);
  const visibleNodes = useMemo(() => {
    const q = query.trim().toLowerCase();
    const endpoints = new Set(violationsOnly ? props.edges.filter(e => e.is_violation).flatMap(e => [e.source_id, e.target_id]) : []);
    return props.nodes.filter((n) => {
      if (!showExternal && n.kind !== "file" && !endpoints.has(n.id)) return false;
      if (layer !== "all" && n.layer !== layer) return false;
      if (violationsOnly && n.violation_count === 0 && !endpoints.has(n.id)) return false;
      return !q || n.path.toLowerCase().includes(q) || n.label.toLowerCase().includes(q);
    });
  }, [props.nodes, props.edges, query, layer, violationsOnly, showExternal]);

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
      <GraphCommandStrip reviews={reviews} snapshot={props.graphSnapshot} cyclesCount={props.cycles.length} query={query} onQuery={setQuery} layer={layer} onLayer={setLayer} violationsOnly={violationsOnly} onViolationsOnly={setViolationsOnly} showExternal={showExternal} onShowExternal={setShowExternal} shownNodes={visibleNodes.length} shownEdges={visibleEdges.length} />
      <GraphCanvas nodes={visibleNodes} edges={visibleEdges} onSelectNode={handleSelectNode} onSelectEdge={handleSelectEdge} />
      <UnresolvedTable items={props.unresolved} />
      <NodeInspectorDrawer node={selectedNode} edges={props.edges} onClose={() => setSelectedNodeId(null)} onSelectEdge={(e) => handleSelectEdge(e.id)} onOpenEvidence={setEvidence} />
      <EdgeInspectorDrawer edge={selectedEdge} onClose={() => setSelectedEdgeId(null)} onOpenEvidence={setEvidence} />
      <EvidenceModal snapshotId={props.analysisSnapshotId} request={evidence} onClose={() => setEvidence(null)} />
    </div>
  );
}
