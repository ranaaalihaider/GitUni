"use client";

import { useMemo, useState } from "react";
import { AlertCircle, AlertTriangle, Code2, Info, KeyRound, Search, ShieldAlert } from "lucide-react";
import type { FindingRecord, FindingSeverity } from "@gituni/contracts";
import { Badge, Card, type BadgeTone } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import { EvidenceModal, type EvidenceRequest } from "./EvidenceModal";

const SEV_ORDER: Record<FindingSeverity, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };

function severityTone(sev: FindingSeverity): BadgeTone {
  if (sev === "critical" || sev === "high") return "error";
  if (sev === "medium") return "warning";
  if (sev === "low") return "secondary";
  return "neutral";
}

const SECRET_LAYER_LABELS: Readonly<Record<string, string>> = {
  provider_signature: "Provider Signature",
  connection_string: "Connection String / URI",
  committed_env_file: "Committed .env File",
  shannon_entropy: "High Entropy",
  ast_contextual: "AST Hardcoded Assignment",
};

function FindingCard({ finding, onOpenEvidence }: { readonly finding: FindingRecord; readonly onOpenEvidence: (req: EvidenceRequest) => void }) {
  const metric = finding.evidence.metric as { value?: number; threshold?: number; source?: string } | undefined;
  const redacted = typeof finding.evidence.redacted_preview === "string" ? finding.evidence.redacted_preview : null;
  const layer = typeof finding.evidence.detection_layer === "string" ? SECRET_LAYER_LABELS[finding.evidence.detection_layer] ?? finding.evidence.detection_layer : null;
  const isSecret = finding.category === "security_secret";
  return (
    <Card className={`p-4 space-y-2 ${isSecret ? "border-l-4 border-l-error" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={severityTone(finding.severity)}>{finding.severity}</Badge>
            <span className="font-mono text-label-sm text-on-surface-variant">{finding.rule_id}</span>
            <Badge tone={isSecret ? "error" : "neutral"}>{isSecret ? "Secrets & Credentials" : finding.category}</Badge>
            {layer ? <Badge tone="secondary">{layer}</Badge> : null}
            {redacted ? <Badge tone="neutral" mono>{redacted}</Badge> : null}
            {finding.estimated ? <Badge tone="warning">≈ Estimated</Badge> : null}
          </div>
          <h3 className="font-title text-title-sm text-on-surface">{finding.title}</h3>
        </div>
        {finding.path ? (
          <Button size="sm" variant="outline" onClick={() => onOpenEvidence({ path: finding.path!, startLine: finding.line_start ?? 1, endLine: finding.line_end ?? (finding.line_start ?? 1) + 20, title: `${finding.rule_id}: ${finding.title}` })}>
            <Code2 className="w-3.5 h-3.5" aria-hidden="true" />View Source Evidence
          </Button>
        ) : null}
      </div>
      <p className="text-body-sm text-on-surface-variant">{finding.message}</p>
      <div className="flex flex-wrap items-center gap-3 text-label-sm text-on-surface-variant pt-1">
        <span className="font-mono text-on-surface">{finding.path ? `${finding.path}${finding.line_start ? `:${finding.line_start}` : ""}` : "Repository-wide"}</span>
        {metric?.source ? <span>Standard: {metric.source}</span> : null}
        {metric && typeof metric.value === "number" ? <span className="font-mono">Measured: {metric.value} (threshold {metric.threshold})</span> : null}
      </div>
    </Card>
  );
}

function FindingsFilterBar(props: {
  readonly query: string;
  readonly onQuery: (v: string) => void;
  readonly severity: string;
  readonly onSeverity: (v: string) => void;
  readonly category: string;
  readonly onCategory: (v: string) => void;
  readonly showInfo: boolean;
  readonly onShowInfo: (v: boolean) => void;
  readonly categories: readonly string[];
  readonly infoCount: number;
  readonly shownCount: number;
}) {
  return (
    <Card className="p-4 flex flex-wrap items-center gap-3 bg-surface/50">
      <div className="relative flex-1 min-w-[220px]">
        <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
        <input type="search" value={props.query} onChange={(e) => props.onQuery(e.target.value)} placeholder="Filter by file path, rule ID (e.g. SM-CC), or title…" aria-label="Search findings" className="w-full h-9 pl-9 pr-3 rounded bg-surface-container-lowest border border-outline-variant text-body-sm" />
      </div>
      <select aria-label="Severity filter" value={props.severity} onChange={(e) => props.onSeverity(e.target.value)} className="h-9 px-2.5 rounded bg-surface-container-lowest border border-outline-variant text-body-sm">
        <option value="all">All severities</option>
        <option value="critical">Critical</option>
        <option value="high">High</option>
        <option value="medium">Medium</option>
        <option value="low">Low</option>
        <option value="info">Info</option>
      </select>
      <select aria-label="Category filter" value={props.category} onChange={(e) => props.onCategory(e.target.value)} className="h-9 px-2.5 rounded bg-surface-container-lowest border border-outline-variant text-body-sm">
        <option value="all">All categories</option>
        {props.categories.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
      <label className="inline-flex items-center gap-2 text-body-sm text-on-surface-variant cursor-pointer">
        <input type="checkbox" checked={props.showInfo} onChange={(e) => props.onShowInfo(e.target.checked)} />
        Show info ({props.infoCount})
      </label>
      <span className="text-label-sm font-mono text-on-surface-variant ml-auto">{props.shownCount} shown</span>
    </Card>
  );
}

function SeveritySummaryGrid(props: {
  readonly findings: readonly FindingRecord[];
  readonly active: string;
  readonly onSelect: (sev: string) => void;
}) {
  const counts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of props.findings) {
    if (f.severity in counts) counts[f.severity as keyof typeof counts] += 1;
  }
  const cards = [
    { key: "critical", label: "Critical", count: counts.critical, icon: ShieldAlert, box: props.active === "critical" ? "bg-error text-on-error ring-2 ring-error/40" : "bg-error text-on-error", iconBox: "bg-on-error text-error", num: "text-on-error", lbl: "text-on-error" },
    { key: "high", label: "High", count: counts.high, icon: AlertCircle, box: props.active === "high" ? "bg-surface-container-lowest ring-2 ring-warning" : "bg-surface-container-lowest", iconBox: "bg-warning text-on-warning", num: "text-warning", lbl: "text-on-surface-variant" },
    { key: "medium", label: "Medium", count: counts.medium, icon: AlertTriangle, box: props.active === "medium" ? "bg-surface-container-lowest ring-2 ring-tertiary" : "bg-surface-container-lowest", iconBox: "bg-tertiary-container text-on-tertiary-container", num: "text-tertiary", lbl: "text-on-surface-variant" },
    { key: "low", label: "Low", count: counts.low, icon: Info, box: props.active === "low" ? "bg-surface-container-lowest ring-2 ring-secondary" : "bg-surface-container-lowest", iconBox: "bg-secondary-container text-on-secondary-container", num: "text-secondary", lbl: "text-on-surface-variant" },
  ] as const;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 items-stretch">
      {cards.map(({ key, label, count, icon: Icon, box, iconBox, num, lbl }) => (
        <button
          key={key}
          type="button"
          onClick={() => props.onSelect(props.active === key ? "all" : key)}
          className={`p-4 rounded-lg shadow-card hover:shadow-card-hover transition-all text-left flex items-center justify-between ${box}`}
        >
          <div>
            <span className={`font-label text-label-md block ${lbl}`}>{label}</span>
            <span className={`font-headline text-headline-lg tabular-nums ${num}`}>{count}</span>
          </div>
          <span className={`w-10 h-10 rounded-md flex items-center justify-center ${iconBox}`}>
            <Icon className="w-5 h-5" aria-hidden="true" />
          </span>
        </button>
      ))}
    </div>
  );
}

function SecretsAlertBanner(props: { readonly count: number; readonly active: boolean; readonly onToggle: () => void }) {
  if (props.count === 0) return null;
  return (
    <Card className="p-4 border-error/60 bg-error/5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <span className="w-9 h-9 rounded-lg bg-error text-on-error flex items-center justify-center shrink-0">
          <KeyRound className="w-4 h-4" aria-hidden="true" />
        </span>
        <div className="space-y-0.5 min-w-0">
          <h2 className="font-title text-title-sm text-error">
            {props.count} Exposed {props.count === 1 ? "Secret or Credential" : "Secrets / Credentials"} Detected
          </h2>
          <p className="text-body-sm text-on-surface-variant">
            Detected via local 5-layer scanning (provider signatures, connection strings, committed .env files, Shannon entropy, and AST assignment context). Raw secret values are redacted and never stored. Rotate exposed keys immediately and add <code className="font-mono">.env*</code> to <code className="font-mono">.gitignore</code>.
          </p>
        </div>
      </div>
      <Button size="sm" variant={props.active ? "outline" : "primary"} onClick={props.onToggle}>
        {props.active ? "Show All Findings" : `Show Exposed Secrets (${props.count})`}
      </Button>
    </Card>
  );
}

export function FindingsWorkspace({ snapshotId, findings, initialCategory = "all" }: { readonly snapshotId: string; readonly findings: readonly FindingRecord[]; readonly initialCategory?: string }) {
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("all");
  const [category, setCategory] = useState(initialCategory);
  const [showInfo, setShowInfo] = useState(false);
  const [evidence, setEvidence] = useState<EvidenceRequest | null>(null);

  const secretCount = useMemo(() => findings.filter((f) => f.category === "security_secret").length, [findings]);
  const categories = useMemo(() => [...new Set(findings.map((f) => f.category))].sort(), [findings]);
  const infoCount = useMemo(() => findings.filter((f) => f.severity === "info").length, [findings]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...findings]
      .filter((f) => (showInfo || f.severity !== "info" || severity === "info") && (severity === "all" || f.severity === severity) && (category === "all" || f.category === category) && (!q || f.title.toLowerCase().includes(q) || f.rule_id.toLowerCase().includes(q) || (f.path ?? "").toLowerCase().includes(q)))
      .sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]);
  }, [findings, query, severity, category, showInfo]);

  return (
    <div className="space-y-5">
      <SecretsAlertBanner count={secretCount} active={category === "security_secret"} onToggle={() => setCategory((c) => (c === "security_secret" ? "all" : "security_secret"))} />
      <SeveritySummaryGrid findings={findings} active={severity} onSelect={setSeverity} />
      <FindingsFilterBar query={query} onQuery={setQuery} severity={severity} onSeverity={setSeverity} category={category} onCategory={setCategory} showInfo={showInfo} onShowInfo={setShowInfo} categories={categories} infoCount={infoCount} shownCount={visible.length} />
      {visible.length === 0 ? (
        <Card className="p-8 text-center text-body-md text-on-surface-variant">No findings match the current filters.</Card>
      ) : (
        <div className="space-y-3">{visible.map((f, i) => <FindingCard key={f.id ?? `${f.rule_id}-${f.path}-${i}`} finding={f} onOpenEvidence={setEvidence} />)}</div>
      )}
      <EvidenceModal snapshotId={snapshotId} request={evidence} onClose={() => setEvidence(null)} />
    </div>
  );
}
