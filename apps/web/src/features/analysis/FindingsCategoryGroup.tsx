"use client";

import { Activity, AlertTriangle, ChevronDown, ChevronRight, Code2, Copy, FileCode2, GitFork, KeyRound, Layers, ShieldCheck, SlidersHorizontal } from "lucide-react";
import type { FindingRecord, FindingSeverity } from "@gituni/contracts";
import { Badge, Card, type BadgeTone } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import type { EvidenceRequest } from "@/components/shared/EvidenceModal";

export interface CategoryStyleMeta {
  readonly label: string;
  readonly icon: typeof Layers;
  readonly accentBorder: string;
  readonly iconBg: string;
}

const CATEGORY_STYLES: Readonly<Record<string, CategoryStyleMeta>> = {
  security_secret: { label: "Secrets & Credentials", icon: KeyRound, accentBorder: "border-t-error", iconBg: "bg-error/15 text-error" },
  architecture: { label: "Architecture & Layers", icon: Layers, accentBorder: "border-t-rose-500", iconBg: "bg-rose-500/15 text-rose-600 dark:text-rose-400" },
  coupling: { label: "Coupling & Cycles", icon: GitFork, accentBorder: "border-t-orange-500", iconBg: "bg-orange-500/15 text-orange-600 dark:text-orange-400" },
  complexity: { label: "Complexity", icon: Activity, accentBorder: "border-t-amber-500", iconBg: "bg-amber-500/15 text-amber-600 dark:text-amber-400" },
  maintainability: { label: "Maintainability", icon: ShieldCheck, accentBorder: "border-t-blue-500", iconBg: "bg-blue-500/15 text-blue-600 dark:text-blue-400" },
  size: { label: "File & Function Size", icon: FileCode2, accentBorder: "border-t-indigo-500", iconBg: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400" },
  duplication: { label: "Code Duplication", icon: Copy, accentBorder: "border-t-violet-500", iconBg: "bg-violet-500/15 text-violet-600 dark:text-violet-400" },
  type_safety: { label: "TypeScript Safety", icon: ShieldCheck, accentBorder: "border-t-teal-500", iconBg: "bg-teal-500/15 text-teal-600 dark:text-teal-400" },
  design: { label: "Design & Structure", icon: SlidersHorizontal, accentBorder: "border-t-cyan-500", iconBg: "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400" },
};

export function getCategoryMeta(cat: string): CategoryStyleMeta {
  return CATEGORY_STYLES[cat] ?? {
    label: cat.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    icon: AlertTriangle,
    accentBorder: "border-t-secondary",
    iconBg: "bg-secondary/15 text-secondary",
  };
}

function severityTone(sev: FindingSeverity): BadgeTone {
  if (sev === "critical" || sev === "high") return "error";
  if (sev === "medium") return "warning";
  if (sev === "low") return "secondary";
  return "neutral";
}

function FindingDetailRow({ finding, onOpenEvidence }: { readonly finding: FindingRecord; readonly onOpenEvidence: (req: EvidenceRequest) => void }) {
  const metric = finding.evidence.metric as { value?: number; threshold?: number; source?: string } | undefined;
  const redacted = typeof finding.evidence.redacted_preview === "string" ? finding.evidence.redacted_preview : null;
  const borderAccent = finding.severity === "critical" ? "border-l-error" : finding.severity === "high" ? "border-l-warning" : finding.severity === "medium" ? "border-l-amber-500" : "border-l-outline-variant";

  return (
    <div className={`p-4 border-l-4 ${borderAccent} flex flex-col lg:flex-row lg:items-start justify-between gap-3 hover:bg-surface/40 transition-colors`}>
      <div className="space-y-1.5 min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={severityTone(finding.severity)}>{finding.severity}</Badge>
          <span className="font-mono text-xs font-semibold text-on-surface-variant">{finding.rule_id}</span>
          {finding.line_start ? <span className="px-1.5 py-0.5 rounded bg-surface border border-outline-variant font-mono text-[11px] text-on-surface">L{finding.line_start}</span> : null}
          {redacted ? <Badge tone="neutral" mono>{redacted}</Badge> : null}
          {finding.category === "layering" ? (
            <Badge tone={finding.estimated ? "warning" : "error"}>{finding.estimated ? "Needs review" : "Rule violation"}</Badge>
          ) : finding.estimated ? <Badge tone="warning">≈ Estimated</Badge> : null}
        </div>
        <h4 className="font-title text-title-sm text-on-surface">{finding.title}</h4>
        <p className="text-body-sm text-on-surface-variant">{finding.message}</p>
        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
          <span className="px-2 py-0.5 rounded bg-surface border border-outline-variant/80 font-mono text-on-surface truncate max-w-[340px]">
            {finding.path ? `${finding.path}${finding.line_start ? `:${finding.line_start}` : ""}` : "Repository-wide"}
          </span>
          {metric && typeof metric.value === "number" ? (
            <span className="px-2 py-0.5 rounded bg-surface border border-outline-variant/80 font-mono text-on-surface-variant">
              Measured <strong className="text-on-surface">{metric.value}</strong> · limit {metric.threshold}
            </span>
          ) : null}
          {metric?.source ? <span className="text-on-surface-variant">Ref: {metric.source}</span> : null}
        </div>
      </div>
      {finding.path ? (
        <div className="shrink-0">
          <Button size="sm" variant="outline" onClick={() => onOpenEvidence({ path: finding.path!, startLine: finding.line_start ?? 1, endLine: finding.line_end ?? (finding.line_start ?? 1) + 20, title: `${finding.rule_id}: ${finding.title}` })}>
            <Code2 className="w-3.5 h-3.5" aria-hidden="true" />Inspect L{finding.line_start ?? 1}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function FindingsGroupPanel(props: {
  readonly groupKey: string;
  readonly title: string;
  readonly mode: "category" | "file";
  readonly items: readonly FindingRecord[];
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly onOpenEvidence: (req: EvidenceRequest) => void;
}) {
  const { groupKey, title, mode, items, expanded, onToggle, onOpenEvidence } = props;
  const meta = mode === "category" ? getCategoryMeta(groupKey) : { label: title, icon: FileCode2, accentBorder: "border-t-secondary", iconBg: "bg-secondary/15 text-secondary" };
  const Icon = meta.icon;
  const crit = items.filter((f) => f.severity === "critical").length;
  const high = items.filter((f) => f.severity === "high").length;
  const med = items.filter((f) => f.severity === "medium").length;

  return (
    <Card className={`overflow-hidden border-t-2 ${meta.accentBorder} shadow-card`}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="w-full px-4 py-3.5 bg-surface/80 hover:bg-surface flex flex-wrap items-center justify-between gap-3 text-left transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          {expanded ? <ChevronDown className="w-4 h-4 text-on-surface-variant shrink-0" /> : <ChevronRight className="w-4 h-4 text-on-surface-variant shrink-0" />}
          <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${meta.iconBg}`}>
            <Icon className="w-4 h-4" aria-hidden="true" />
          </span>
          <span className={`font-semibold text-on-surface truncate ${mode === "file" ? "font-mono text-sm" : "font-title text-title-sm"}`}>{title}</span>
          <span className="px-2 py-0.5 rounded-full bg-surface-container-lowest border border-outline-variant font-mono text-xs font-bold text-on-surface tabular-nums">
            {items.length}
          </span>
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[11px]">
          {crit > 0 ? <Badge tone="error">{crit} crit</Badge> : null}
          {high > 0 ? <Badge tone="warning">{high} high</Badge> : null}
          {med > 0 ? <Badge tone="secondary">{med} med</Badge> : null}
        </div>
      </button>
      {expanded ? (
        <div className="divide-y divide-outline-variant/80 border-t border-outline-variant">
          {items.map((f, idx) => <FindingDetailRow key={f.id ?? `${f.rule_id}-${f.path}-${idx}`} finding={f} onOpenEvidence={onOpenEvidence} />)}
        </div>
      ) : null}
    </Card>
  );
}
