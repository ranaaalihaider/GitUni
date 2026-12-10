"use client";

import { Code2, X } from "lucide-react";
import type { GraphEdgeRecord, GraphNodeRecord } from "@gituni/contracts";
import { Badge } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import type { EvidenceRequest } from "@/features/analysis/EvidenceModal";

function InfoRow({ label, value }: { readonly label: string; readonly value: string | number }) {
  return (
    <div className="flex items-center justify-between py-1.5 border-b border-outline-variant/60 text-body-sm gap-3">
      <span className="text-on-surface-variant shrink-0">{label}</span>
      <span className="font-mono text-on-surface text-right break-all">{value}</span>
    </div>
  );
}

function EdgeDirectionList({
  title,
  edges,
  direction,
  onSelectEdge,
}: {
  readonly title: string;
  readonly edges: readonly GraphEdgeRecord[];
  readonly direction: "in" | "out";
  readonly onSelectEdge: (e: GraphEdgeRecord) => void;
}) {
  return (
    <div>
      <h3 className="text-label-md font-semibold text-on-surface mb-1.5">{title} ({edges.length})</h3>
      {edges.length === 0 ? (
        <p className="text-body-sm text-on-surface-variant">None</p>
      ) : (
        <ul className="divide-y divide-outline-variant border border-outline-variant rounded max-h-44 overflow-y-auto">
          {edges.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => onSelectEdge(e)}
                className="w-full px-3 py-2 text-left hover:bg-surface flex items-center justify-between gap-2 text-body-sm"
              >
                <span className="font-mono text-mono-sm text-secondary truncate">{direction === "out" ? e.target_id : e.source_id}</span>
                <span className="shrink-0 flex items-center gap-1.5">
                  <Badge tone={e.is_violation ? "error" : "neutral"}>{e.type}</Badge>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NodeHeader({ node, onClose }: { readonly node: GraphNodeRecord; readonly onClose: () => void }) {
  return (
    <div className="px-5 py-4 border-b border-outline-variant bg-surface flex items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <h2 className="font-mono text-mono-sm font-semibold text-on-surface break-all">{node.path}</h2>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="secondary">{node.layer}</Badge>
          <Badge tone="neutral">{node.role}</Badge>
          <Badge tone="neutral">zone: {node.execution_zone}</Badge>
          {node.in_cycle ? <Badge tone="warning">in cycle</Badge> : null}
          {node.is_god ? <Badge tone="error">god module</Badge> : null}
          {node.is_dead ? <Badge tone="warning">dead candidate</Badge> : null}
        </div>
      </div>
      <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close node inspector"><X className="w-4 h-4" /></Button>
    </div>
  );
}

export function NodeInspectorDrawer({ node, edges, onClose, onSelectEdge, onOpenEvidence }: { readonly node: GraphNodeRecord | null; readonly edges: readonly GraphEdgeRecord[]; readonly onClose: () => void; readonly onSelectEdge: (e: GraphEdgeRecord) => void; readonly onOpenEvidence: (req: EvidenceRequest) => void }) {
  if (!node) return null;
  const inbound = edges.filter((e) => !e.meta.factual_barrel_hop && e.target_id === node.id);
  const outbound = edges.filter((e) => !e.meta.factual_barrel_hop && e.source_id === node.id);
  return (
    <div className="fixed inset-0 z-[60] bg-black/30 flex justify-end" role="dialog" aria-modal="true" aria-label="Node inspector">
      <aside className="w-full max-w-lg bg-surface-container-lowest border-l border-outline-variant h-full flex flex-col shadow-xl">
        <NodeHeader node={node} onClose={onClose} />
        <div className="p-5 overflow-y-auto flex-1 space-y-5">
          {node.kind === "file" ? (
            <div className="flex justify-end">
              <Button size="sm" variant="outline" onClick={() => onOpenEvidence({ path: node.path, startLine: 1, endLine: Math.min(40, Math.max(1, node.loc)), title: node.path })}>
                <Code2 className="w-4 h-4" aria-hidden="true" />View live source
              </Button>
            </div>
          ) : null}
          <div>
            <InfoRow label="Layer confidence" value={`${Math.round(node.layer_confidence * 100)}% (${node.layer_reason})`} />
            {node.layer_conflict_note ? <InfoRow label="Layer conflict" value={node.layer_conflict_note} /> : null}
            <InfoRow label="LOC / Functions / Exports" value={`${node.loc} / ${node.function_count} / ${node.export_count}`} />
            <InfoRow label="Violations (count / score)" value={`${node.violation_count} / ${node.violation_score}`} />
            <InfoRow label="PageRank / Betweenness" value={`${node.features_raw.pagerank ?? 0} / ${node.features_raw.betweenness ?? 0}`} />
            <InfoRow label="Community ID" value={node.community_id ?? "—"} />
          </div>
          <EdgeDirectionList title="Outbound dependencies" edges={outbound} direction="out" onSelectEdge={onSelectEdge} />
          <EdgeDirectionList title="Inbound dependents" edges={inbound} direction="in" onSelectEdge={onSelectEdge} />
        </div>
      </aside>
    </div>
  );
}
