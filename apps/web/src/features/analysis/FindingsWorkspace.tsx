"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, AlertTriangle, FileCode2, FolderTree, Info, KeyRound, Search, ShieldAlert } from "lucide-react";
import type { FindingRecord, FindingSeverity } from "@gituni/contracts";
import { Card } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import { EvidenceModal, type EvidenceRequest } from "@/components/shared/EvidenceModal";
import { FindingsGroupPanel, getCategoryMeta } from "./FindingsCategoryGroup";

const SEV_ORDER: Record<FindingSeverity, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };

function FindingsHeroHeader(props: {
  readonly findings: readonly FindingRecord[];
  readonly activeSeverity: string;
  readonly onSelectSeverity: (sev: string) => void;
}) {
  const counts = { critical: 0, high: 0, medium: 0, low: 0 };
  const affectedFiles = new Set<string>();
  for (const f of props.findings) {
    if (f.severity in counts) counts[f.severity as keyof typeof counts] += 1;
    if (f.severity !== "info" && f.path) affectedFiles.add(f.path);
  }
  const tiles = [
    { key: "critical", label: "Critical", count: counts.critical, icon: ShieldAlert, tone: "text-red-300", ring: "ring-red-400" },
    { key: "high", label: "High", count: counts.high, icon: AlertCircle, tone: "text-amber-300", ring: "ring-amber-400" },
    { key: "medium", label: "Medium", count: counts.medium, icon: AlertTriangle, tone: "text-sky-300", ring: "ring-sky-400" },
    { key: "low", label: "Low", count: counts.low, icon: Info, tone: "text-emerald-300", ring: "ring-emerald-400" },
  ] as const;

  return (
    <section className="rounded-xl border border-outline-variant bg-header text-on-header p-5 shadow-elevated space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-sm text-on-header">Static Analysis Findings</h1>
          <p className="text-body-sm text-on-header/70 mt-0.5">
            {counts.critical + counts.high + counts.medium + counts.low} actionable issues across {affectedFiles.size} files — click any severity or category card to triage.
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {tiles.map(({ key, label, count, icon: Icon, tone, ring }) => {
          const active = props.activeSeverity === key;
          return (
            <button key={key} type="button" onClick={() => props.onSelectSeverity(active ? "all" : key)} className={`rounded-lg bg-header-subtle/90 border border-on-header/10 px-4 py-3 text-left flex items-center justify-between transition-all hover:bg-header-subtle ${active ? `ring-2 ${ring}` : ""}`}>
              <div>
                <span className="text-[11px] font-mono uppercase tracking-wider text-on-header/65 block">{label}</span>
                <span className={`font-headline text-headline-md tabular-nums ${tone}`}>{count}</span>
              </div>
              <Icon className={`w-5 h-5 ${tone}`} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </section>
  );
}

function CategoryOverviewGrid(props: {
  readonly findings: readonly FindingRecord[];
  readonly activeCategory: string;
  readonly onSelectCategory: (c: string) => void;
}) {
  const stats = useMemo(() => {
    const map = new Map<string, { count: number; crit: number; high: number }>();
    for (const f of props.findings) {
      if (f.severity === "info") continue;
      const cur = map.get(f.category) ?? { count: 0, crit: 0, high: 0 };
      cur.count += 1;
      if (f.severity === "critical") cur.crit += 1;
      if (f.severity === "high") cur.high += 1;
      map.set(f.category, cur);
    }
    return [...map.entries()].sort((a, b) => b[1].crit - a[1].crit || b[1].count - a[1].count);
  }, [props.findings]);

  if (stats.length === 0) return null;
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
      {stats.map(([cat, info]) => {
        const meta = getCategoryMeta(cat);
        const Icon = meta.icon;
        const active = props.activeCategory === cat;
        return (
          <button key={cat} type="button" onClick={() => props.onSelectCategory(active ? "all" : cat)} className={`p-3.5 rounded-xl border border-outline-variant border-t-2 ${meta.accentBorder} bg-surface-container-lowest shadow-card hover:shadow-card-hover text-left transition-all ${active ? "ring-2 ring-primary" : ""}`}>
            <div className="flex items-center justify-between gap-2">
              <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${meta.iconBg}`}><Icon className="w-4 h-4" aria-hidden="true" /></span>
              <span className="font-headline text-title-lg text-on-surface tabular-nums">{info.count}</span>
            </div>
            <div className="mt-2 font-title text-xs font-semibold text-on-surface truncate">{meta.label}</div>
            <div className="text-[11px] font-mono text-on-surface-variant mt-0.5">
              {info.crit > 0 ? `${info.crit} crit` : info.high > 0 ? `${info.high} high` : "medium / low"}
            </div>
          </button>
        );
      })}
    </div>
  );
}

function FindingsControlsBar(props: {
  readonly query: string;
  readonly onQuery: (v: string) => void;
  readonly groupBy: "category" | "file";
  readonly onGroupBy: (m: "category" | "file") => void;
  readonly showInfo: boolean;
  readonly onShowInfo: (v: boolean) => void;
  readonly infoCount: number;
  readonly shownCount: number;
  readonly onExpandAll: () => void;
  readonly onCollapseAll: () => void;
}) {
  return (
    <Card className="p-3.5 flex flex-wrap items-center gap-3 bg-surface/60">
      <div className="relative flex-1 min-w-[220px]">
        <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
        <input type="search" value={props.query} onChange={(e) => props.onQuery(e.target.value)} placeholder="Search file path, rule ID (e.g. SM-CC), or message…" aria-label="Search findings" className="w-full h-9 pl-9 pr-3 rounded-lg bg-surface-container-lowest border border-outline-variant text-body-sm" />
      </div>
      <div className="inline-flex items-center rounded-lg bg-surface-container-lowest p-0.5 border border-outline-variant font-mono text-xs">
        <button type="button" onClick={() => props.onGroupBy("category")} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md ${props.groupBy === "category" ? "bg-primary text-on-primary font-semibold" : "text-on-surface-variant hover:text-on-surface"}`}>
          <FolderTree className="w-3.5 h-3.5" aria-hidden="true" />By Category
        </button>
        <button type="button" onClick={() => props.onGroupBy("file")} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md ${props.groupBy === "file" ? "bg-primary text-on-primary font-semibold" : "text-on-surface-variant hover:text-on-surface"}`}>
          <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />By File
        </button>
      </div>
      <div className="flex items-center gap-1.5">
        <Button size="sm" variant="ghost" onClick={props.onExpandAll}>Expand all</Button>
        <Button size="sm" variant="ghost" onClick={props.onCollapseAll}>Collapse all</Button>
      </div>
      <label className="inline-flex items-center gap-1.5 text-xs text-on-surface-variant cursor-pointer">
        <input type="checkbox" checked={props.showInfo} onChange={(e) => props.onShowInfo(e.target.checked)} />
        Info ({props.infoCount})
      </label>
      <span className="text-xs font-mono text-on-surface-variant ml-auto">{props.shownCount} shown</span>
    </Card>
  );
}

function buildGroupedFindings(visible: readonly FindingRecord[], groupBy: "category" | "file") {
  const map = new Map<string, FindingRecord[]>();
  for (const f of visible) {
    const k = groupBy === "category" ? f.category : (f.path ?? "Repository-wide");
    const list = map.get(k) ?? [];
    list.push(f);
    map.set(k, list);
  }
  return [...map.entries()].sort((a, b) => SEV_ORDER[a[1][0]!.severity] - SEV_ORDER[b[1][0]!.severity] || b[1].length - a[1].length);
}

export function FindingsWorkspace({ snapshotId, findings, initialCategory = "all" }: { readonly snapshotId: string; readonly findings: readonly FindingRecord[]; readonly initialCategory?: string }) {
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("all");
  const [category, setCategory] = useState(initialCategory);
  const [groupBy, setGroupBy] = useState<"category" | "file">("category");
  const [showInfo, setShowInfo] = useState(false);
  const [collapsed, setCollapsed] = useState<Readonly<Record<string, boolean>>>({});
  const [evidence, setEvidence] = useState<EvidenceRequest | null>(null);

  const secretCount = useMemo(() => findings.filter((f) => f.category === "security_secret").length, [findings]);
  const infoCount = useMemo(() => findings.filter((f) => f.severity === "info").length, [findings]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...findings]
      .filter((f) => (showInfo || f.severity !== "info" || severity === "info") && (severity === "all" || f.severity === severity) && (category === "all" || f.category === category) && (!q || f.title.toLowerCase().includes(q) || f.rule_id.toLowerCase().includes(q) || f.message.toLowerCase().includes(q) || (f.path ?? "").toLowerCase().includes(q)))
      .sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]);
  }, [findings, query, severity, category, showInfo]);
  const groups = useMemo(() => buildGroupedFindings(visible, groupBy), [visible, groupBy]);

  return (
    <div className="space-y-5">
      <FindingsHeroHeader findings={findings} activeSeverity={severity} onSelectSeverity={setSeverity} />
      {secretCount > 0 ? (
        <Card className="p-3.5 border-error/50 bg-error/5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-body-sm text-on-surface">
            <KeyRound className="w-4 h-4 text-error shrink-0" aria-hidden="true" />
            <span><strong className="text-error">{secretCount} exposed secrets / credentials</strong> detected in this commit.</span>
          </div>
          <Link href={`/analyses/${snapshotId}/secrets`} className="px-3 py-1.5 rounded-lg bg-error text-on-error text-xs font-semibold hover:opacity-90 transition-opacity">
            Open Secrets Vault →
          </Link>
        </Card>
      ) : null}
      <CategoryOverviewGrid findings={findings} activeCategory={category} onSelectCategory={setCategory} />
      <FindingsControlsBar query={query} onQuery={setQuery} groupBy={groupBy} onGroupBy={setGroupBy} showInfo={showInfo} onShowInfo={setShowInfo} infoCount={infoCount} shownCount={visible.length} onExpandAll={() => setCollapsed({})} onCollapseAll={() => setCollapsed(Object.fromEntries(groups.map(([k]) => [k, true])))} />
      {groups.length === 0 ? (
        <Card className="p-8 text-center text-body-md text-on-surface-variant">No findings match the current filters.</Card>
      ) : (
        <div className="space-y-3">
          {groups.map(([k, items], idx) => (
            <FindingsGroupPanel key={k} groupKey={k} title={groupBy === "category" ? getCategoryMeta(k).label : k} mode={groupBy} items={items} expanded={collapsed[k] === undefined ? idx < 2 || groups.length <= 3 : !collapsed[k]} onToggle={() => setCollapsed((p) => ({ ...p, [k]: !(p[k] === undefined ? !(idx < 2 || groups.length <= 3) : p[k]) }))} onOpenEvidence={setEvidence} />
          ))}
        </div>
      )}
      <EvidenceModal snapshotId={snapshotId} request={evidence} onClose={() => setEvidence(null)} />
    </div>
  );
}
