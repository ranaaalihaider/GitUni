"use client";

import { Code2, X } from "lucide-react";
import type { CodeSymbolRecord, FileMetricRecord } from "@gituni/contracts";
import { Badge } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import type { EvidenceRequest } from "@/components/shared/EvidenceModal";

export interface FileDetailDrawerProps {
  readonly file: FileMetricRecord | null;
  readonly symbols: readonly CodeSymbolRecord[];
  readonly onClose: () => void;
  readonly onOpenEvidence: (req: EvidenceRequest) => void;
}

function StatRow({ label, value }: { readonly label: string; readonly value: string | number }) {
  return (
    <div className="flex items-center justify-between py-1.5 border-b border-outline-variant/60 text-body-sm">
      <span className="text-on-surface-variant">{label}</span>
      <span className="font-mono text-on-surface">{value}</span>
    </div>
  );
}

function FileStatsList({ file }: { readonly file: FileMetricRecord }) {
  return (
    <div>
      <h3 className="text-label-md text-on-surface font-semibold mb-2">Static Metrics</h3>
      <StatRow label="LOC / SLOC / Comments" value={`${file.loc} / ${file.sloc} / ${file.comment_lines}`} />
      <StatRow label="Cyclomatic (avg / max)" value={`${file.cc_avg} / ${file.cc_max}`} />
      <StatRow label="Cognitive (avg / max)" value={`${file.cognitive_avg} / ${file.cognitive_max}`} />
      <StatRow label="Maintainability Index" value={`${file.maintainability_index} / 100`} />
      <StatRow label="Halstead Volume / Effort" value={`${file.halstead_volume} / ${file.halstead_effort}`} />
      <StatRow label="Nesting / Params / Stmts" value={`${file.max_nesting} / ${file.max_params} / ${file.max_statements}`} />
      <StatRow label="Fan-In / Fan-Out / Instability" value={`${file.fan_in} / ${file.fan_out} / ${file.instability}`} />
      <StatRow label="CBO / Depth from entry" value={`${file.cbo} / ${file.depth_from_entry ?? "unreachable"}`} />
      <StatRow label="Duplication / TS any / !" value={`${(file.duplication_ratio * 100).toFixed(1)}% / ${file.any_count} / ${file.non_null_count}`} />
      {file.lcom4_max !== null ? <StatRow label="OOP LCOM4 / WMC max" value={`${file.lcom4_max} / ${file.wmc_max ?? 0}`} /> : null}
      {file.hooks_used.length > 0 ? <StatRow label="React Hooks" value={file.hooks_used.join(", ")} /> : null}
    </div>
  );
}

function FileSymbolsList({
  filePath,
  symbols,
  onOpenEvidence,
}: {
  readonly filePath: string;
  readonly symbols: readonly CodeSymbolRecord[];
  readonly onOpenEvidence: (req: EvidenceRequest) => void;
}) {
  return (
    <div>
      <h3 className="text-label-md text-on-surface font-semibold mb-2">Extracted Symbols ({symbols.length})</h3>
      {symbols.length === 0 ? (
        <p className="text-body-sm text-on-surface-variant">No named symbols extracted in this file.</p>
      ) : (
        <ul className="divide-y divide-outline-variant border border-outline-variant rounded">
          {symbols.map((s) => (
            <li key={`${s.kind}-${s.name}-${s.start_line}`} className="p-2.5 flex items-center justify-between gap-2 text-body-sm">
              <div className="min-w-0">
                <span className="font-mono text-on-surface">{s.name}</span>
                <span className="ml-2 text-on-surface-variant text-label-sm">{s.kind} · L{s.start_line}–{s.end_line}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono text-label-sm text-on-surface-variant">CC {s.cc} · Cog {s.cognitive}</span>
                <button type="button" onClick={() => onOpenEvidence({ path: filePath, startLine: s.start_line, endLine: s.end_line, title: `${s.kind} ${s.name}` })} className="text-secondary hover:underline text-label-sm">
                  Code
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function FileDetailDrawer({ file, symbols, onClose, onOpenEvidence }: FileDetailDrawerProps) {
  if (!file) return null;
  return (
    <div className="fixed inset-0 z-40 bg-black/30 flex justify-end" role="dialog" aria-modal="true" aria-label="File metrics detail">
      <aside className="w-full max-w-xl bg-surface-container-lowest border-l border-outline-variant h-full flex flex-col shadow-xl">
        <div className="px-5 py-4 border-b border-outline-variant bg-surface flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 className="font-mono text-mono-sm text-on-surface break-all font-semibold">{file.path}</h2>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="neutral">{file.role}</Badge>
              {file.directive !== "none" ? <Badge tone="secondary">{file.directive}</Badge> : null}
              {file.is_entry_point ? <Badge tone="success">entry point</Badge> : null}
              {file.is_barrel ? <Badge tone="warning">barrel</Badge> : null}
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close drawer"><X className="w-4 h-4" /></Button>
        </div>
        <div className="p-5 overflow-y-auto flex-1 space-y-6">
          <div className="flex justify-end">
            <Button size="sm" variant="outline" onClick={() => onOpenEvidence({ path: file.path, startLine: 1, endLine: Math.min(40, Math.max(1, file.loc)), title: "File header preview" })}>
              <Code2 className="w-4 h-4" aria-hidden="true" />View live source snippet
            </Button>
          </div>
          <FileStatsList file={file} />
          <FileSymbolsList filePath={file.path} symbols={symbols} onOpenEvidence={onOpenEvidence} />
        </div>
      </aside>
    </div>
  );
}
