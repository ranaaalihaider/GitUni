"use client";

import { Code2, X } from "lucide-react";
import type { GraphEdgeRecord } from "@gituni/contracts";
import { Alert, Badge } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import type { EvidenceRequest } from "@/components/shared/EvidenceModal";

function EdgeEvidenceList({ edge, onOpenEvidence }: { readonly edge: GraphEdgeRecord; readonly onOpenEvidence: (req: EvidenceRequest) => void }) {
  return (
    <div>
      <h3 className="text-label-md font-semibold text-on-surface mb-2">Source Evidence ({edge.evidence.length})</h3>
      <ul className="divide-y divide-outline-variant border border-outline-variant rounded">
        {edge.evidence.map((ev, idx) => (
          <li key={`${ev.file}-${ev.line}-${idx}`} className="px-3 py-2 flex items-center justify-between gap-2 text-body-sm">
            <span className="font-mono text-mono-sm text-on-surface truncate">{ev.file}:{ev.line}</span>
            <Button size="sm" variant={idx === 0 ? "primary" : "outline"} onClick={() => onOpenEvidence({ path: ev.file, startLine: ev.line, endLine: ev.line + 12, title: `${edge.type}: ${edge.source_id} → ${edge.target_id}` })}>
              <Code2 className="w-3.5 h-3.5" aria-hidden="true" />View Proof
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function EdgeInspectorDrawer({ edge, onClose, onOpenEvidence }: { readonly edge: GraphEdgeRecord | null; readonly onClose: () => void; readonly onOpenEvidence: (req: EvidenceRequest) => void }) {
  if (!edge) return null;
  return (
    <div className="fixed inset-0 z-[60] bg-black/30 flex justify-end" role="dialog" aria-modal="true" aria-label="Edge inspector">
      <aside className="w-full max-w-lg bg-surface-container-lowest border-l border-outline-variant h-full flex flex-col shadow-xl">
        <div className="px-5 py-4 border-b border-outline-variant bg-surface flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={edge.is_violation ? (edge.is_estimated ? "warning" : "error") : "secondary"}>{edge.type}</Badge>
              <Badge tone="neutral">weight {edge.weight}</Badge>
              {edge.is_type_only ? <Badge tone="neutral">type-only</Badge> : null}
              {edge.is_dynamic ? <Badge tone="neutral">dynamic</Badge> : null}
              {edge.via_barrel ? <Badge tone="warning">via barrel</Badge> : null}
              {edge.crosses_server_client ? <Badge tone="warning">server/client</Badge> : null}
            </div>
            <h2 className="font-mono text-mono-sm text-on-surface break-all">{edge.source_id} → {edge.target_id}</h2>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close edge inspector"><X className="w-4 h-4" /></Button>
        </div>
        <div className="p-5 overflow-y-auto flex-1 space-y-5">
          {edge.is_violation ? <Alert tone={edge.is_estimated ? "warning" : "error"}><strong>{edge.is_estimated ? "Review" : "Violation"} · {edge.violation_type} ({edge.severity}):</strong> {edge.violation_reason}</Alert> : null}
          <div className="text-body-sm space-y-1.5">
            <div className="flex justify-between py-1 border-b border-outline-variant/60"><span className="text-on-surface-variant">Crosses folder / feature</span><span className="font-mono">{edge.crosses_folder ? "Yes" : "No"} / {edge.crosses_feature ? "Yes" : "No"}</span></div>
            <div className="flex justify-between py-1 border-b border-outline-variant/60"><span className="text-on-surface-variant">Edge ID</span><span className="font-mono">{edge.id}</span></div>
          </div>
          <EdgeEvidenceList edge={edge} onOpenEvidence={onOpenEvidence} />
        </div>
      </aside>
    </div>
  );
}
