"use client";

import { useMemo, useState } from "react";
import { ArrowUpDown, Search } from "lucide-react";
import type { CodeSymbolRecord, FileMetricRecord } from "@gituni/contracts";
import { Badge, Card } from "@/components/ui/Primitives";
import { EvidenceModal, type EvidenceRequest } from "@/components/shared/EvidenceModal";
import { FileDetailDrawer } from "./FileDetailDrawer";

type SortKey = "path" | "loc" | "cc_max" | "cognitive_max" | "maintainability_index" | "fan_out" | "duplication_ratio";

const COLUMNS: ReadonlyArray<readonly [SortKey, string]> = [
  ["path", "File Path"], ["loc", "LOC"], ["cc_max", "CC Max"],
  ["cognitive_max", "Cog Max"], ["maintainability_index", "MI"],
  ["fan_out", "Fan-Out"], ["duplication_ratio", "Dup %"],
];

function miBadgeTone(mi: number): "success" | "warning" | "error" {
  return mi >= 20 ? "success" : mi >= 10 ? "warning" : "error";
}

function filterAndSortFiles(params: {
  readonly files: readonly FileMetricRecord[];
  readonly query: string;
  readonly showTests: boolean;
  readonly roleFilter: string;
  readonly flagFilter: string;
  readonly sortKey: SortKey;
  readonly sortAsc: boolean;
}): readonly FileMetricRecord[] {
  const q = params.query.trim().toLowerCase();
  return [...params.files]
    .filter((f) => {
      if (!params.showTests && (f.is_test || f.is_config)) return false;
      if (params.roleFilter !== "all" && f.role !== params.roleFilter) return false;
      if (params.flagFilter === "high_cc" && f.cc_max < 15) return false;
      if (params.flagFilter === "large" && f.loc <= 300) return false;
      if (params.flagFilter === "low_mi" && f.maintainability_index >= 20) return false;
      if (params.flagFilter === "any" && f.any_count === 0) return false;
      return !q || f.path.toLowerCase().includes(q) || f.role.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      const av = a[params.sortKey];
      const bv = b[params.sortKey];
      const cmp = typeof av === "string" ? av.localeCompare(String(bv)) : Number(av) - Number(bv);
      return params.sortAsc ? cmp : -cmp;
    });
}

function MetricsFilterToolbar(props: {
  readonly query: string;
  readonly onQuery: (v: string) => void;
  readonly roleFilter: string;
  readonly onRole: (v: string) => void;
  readonly flagFilter: string;
  readonly onFlag: (v: string) => void;
  readonly showTests: boolean;
  readonly onShowTests: (v: boolean) => void;
  readonly roles: readonly string[];
  readonly count: number;
}) {
  return (
    <div className="p-4 border-b border-outline-variant flex flex-wrap items-center gap-3 bg-surface/50">
      <div className="relative flex-1 min-w-[220px]">
        <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
        <input type="search" value={props.query} onChange={(e) => props.onQuery(e.target.value)} placeholder="Search file path or role…" aria-label="Search files" className="w-full h-9 pl-9 pr-3 rounded bg-surface-container-lowest border border-outline-variant text-body-sm text-on-surface" />
      </div>
      <select aria-label="Filter by role" value={props.roleFilter} onChange={(e) => props.onRole(e.target.value)} className="h-9 px-2.5 rounded bg-surface-container-lowest border border-outline-variant text-body-sm">
        <option value="all">All roles</option>
        {props.roles.map((r) => <option key={r} value={r}>{r}</option>)}
      </select>
      <select aria-label="Filter by threshold" value={props.flagFilter} onChange={(e) => props.onFlag(e.target.value)} className="h-9 px-2.5 rounded bg-surface-container-lowest border border-outline-variant text-body-sm">
        <option value="all">All files</option>
        <option value="high_cc">CC max ≥ 15</option>
        <option value="large">LOC &gt; 300</option>
        <option value="low_mi">MI &lt; 20</option>
        <option value="any">Has explicit any</option>
      </select>
      <label className="inline-flex items-center gap-2 text-body-sm text-on-surface-variant cursor-pointer">
        <input type="checkbox" checked={props.showTests} onChange={(e) => props.onShowTests(e.target.checked)} />
        Include tests &amp; configs
      </label>
      <span className="text-label-sm font-mono text-on-surface-variant ml-auto">{props.count} files</span>
    </div>
  );
}

function MetricsTable({ rows, onSort, onSelect }: { readonly rows: readonly FileMetricRecord[]; readonly onSort: (k: SortKey) => void; readonly onSelect: (f: FileMetricRecord) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse text-body-sm">
        <thead className="bg-surface border-b border-outline-variant text-label-sm text-on-surface-variant">
          <tr>
            {COLUMNS.map(([key, label]) => (
              <th key={key} className="px-4 py-2.5 font-medium">
                <button type="button" onClick={() => onSort(key)} className="inline-flex items-center gap-1 hover:text-on-surface">
                  {label}<ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                </button>
              </th>
            ))}
            <th className="px-4 py-2.5 font-medium">Role</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant">
          {rows.map((f) => (
            <tr key={f.path} onClick={() => onSelect(f)} className="hover:bg-surface/70 cursor-pointer transition-colors">
              <td className="px-4 py-2.5 font-mono text-mono-sm text-secondary">{f.path}</td>
              <td className="px-4 py-2.5 font-mono">{f.loc}</td>
              <td className="px-4 py-2.5 font-mono">{f.cc_max}</td>
              <td className="px-4 py-2.5 font-mono">{f.cognitive_max}</td>
              <td className="px-4 py-2.5"><Badge tone={miBadgeTone(f.maintainability_index)}>{f.maintainability_index}</Badge></td>
              <td className="px-4 py-2.5 font-mono">{f.fan_out}</td>
              <td className="px-4 py-2.5 font-mono">{(f.duplication_ratio * 100).toFixed(1)}%</td>
              <td className="px-4 py-2.5"><Badge tone="neutral">{f.role}</Badge></td>
            </tr>
          ))}
          {rows.length === 0 ? <tr><td colSpan={8} className="px-4 py-8 text-center text-on-surface-variant">No files match the current filter.</td></tr> : null}
        </tbody>
      </table>
    </div>
  );
}

export function MetricsWorkspace({ snapshotId, files, symbols }: { readonly snapshotId: string; readonly files: readonly FileMetricRecord[]; readonly symbols: readonly CodeSymbolRecord[] }) {
  const [query, setQuery] = useState("");
  const [showTests, setShowTests] = useState(false);
  const [roleFilter, setRoleFilter] = useState("all");
  const [flagFilter, setFlagFilter] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey>("cc_max");
  const [sortAsc, setSortAsc] = useState(false);
  const [selectedFile, setSelectedFile] = useState<FileMetricRecord | null>(null);
  const [evidence, setEvidence] = useState<EvidenceRequest | null>(null);

  const roles = useMemo(() => [...new Set(files.map((f) => f.role))].sort(), [files]);
  const rows = useMemo(() => filterAndSortFiles({ files, query, showTests, roleFilter, flagFilter, sortKey, sortAsc }), [files, query, showTests, roleFilter, flagFilter, sortKey, sortAsc]);
  const drawerSymbols = useMemo(() => (selectedFile ? symbols.filter((s) => s.path === selectedFile.path) : []), [selectedFile, symbols]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortAsc((v) => !v);
    else { setSortKey(key); setSortAsc(key === "path"); }
  }

  return (
    <>
      <Card className="overflow-hidden">
        <MetricsFilterToolbar query={query} onQuery={setQuery} roleFilter={roleFilter} onRole={setRoleFilter} flagFilter={flagFilter} onFlag={setFlagFilter} showTests={showTests} onShowTests={setShowTests} roles={roles} count={rows.length} />
        <MetricsTable rows={rows} onSort={toggleSort} onSelect={setSelectedFile} />
      </Card>
      <FileDetailDrawer file={selectedFile} symbols={drawerSymbols} onClose={() => setSelectedFile(null)} onOpenEvidence={setEvidence} />
      <EvidenceModal snapshotId={snapshotId} request={evidence} onClose={() => setEvidence(null)} />
    </>
  );
}
