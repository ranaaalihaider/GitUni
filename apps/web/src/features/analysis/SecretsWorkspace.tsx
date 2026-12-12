"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Code2, FileCode2, FileWarning, KeyRound, Lock, Search, ShieldAlert, Wrench } from "lucide-react";
import type { FindingRecord } from "@gituni/contracts";
import { Badge, Card } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import { EvidenceModal, type EvidenceRequest } from "@/components/shared/EvidenceModal";

const DETECTION_LAYERS = [
  { key: "provider_signature", label: "Provider Signatures", short: "Provider Key", desc: "Groq, OpenAI, GitHub, AWS, Supabase, Stripe, Webhook, Google, Slack, JWTs & Private Keys." },
  { key: "connection_string", label: "Connection Strings", short: "Conn URI", desc: "PostgreSQL, MongoDB, MySQL, Redis, AMQP embedded passwords & Bearer tokens." },
  { key: "committed_env_file", label: "Committed .env Files", short: "Tracked .env", desc: "Real .env / .env.local / .env.production files tracked in Git." },
  { key: "shannon_entropy", label: "Shannon Entropy", short: "High Entropy", desc: "High-randomness secret literals regardless of variable naming." },
  { key: "ast_contextual", label: "AST Hardcoded Creds", short: "AST Context", desc: "Hardcoded credentials assigned to password/secret/token/key identifiers." },
] as const;

const LAYER_META: Readonly<Record<string, { readonly label: string; readonly short: string }>> = Object.fromEntries(
  DETECTION_LAYERS.map((l) => [l.key, { label: l.label, short: l.short }])
);

function SecurityPostureHero({ secrets }: { readonly secrets: readonly FindingRecord[] }) {
  const critical = secrets.filter((s) => s.severity === "critical").length;
  const affectedFiles = new Set(secrets.map((s) => s.path).filter(Boolean)).size;
  const envCount = secrets.filter((s) => s.evidence.detection_layer === "committed_env_file").length;
  const isClean = secrets.length === 0;

  const stats = [
    { label: "Total Exposed", value: secrets.length, tone: isClean ? "text-emerald-300" : "text-red-300" },
    { label: "Critical Keys / URIs", value: critical, tone: critical > 0 ? "text-red-300" : "text-on-header" },
    { label: "Affected Files", value: affectedFiles, tone: "text-amber-300" },
    { label: "Committed .env Vars", value: envCount, tone: envCount > 0 ? "text-amber-300" : "text-on-header" },
  ] as const;

  return (
    <section className="rounded-xl border border-outline-variant bg-header text-on-header p-5 sm:p-6 shadow-elevated space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${isClean ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40" : "bg-red-500/20 text-red-300 border border-red-400/45"}`}>
            {isClean ? <CheckCircle2 className="w-6 h-6" aria-hidden="true" /> : <ShieldAlert className="w-6 h-6" aria-hidden="true" />}
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-2 py-0.5 rounded-full font-mono text-[11px] font-bold uppercase tracking-wider ${isClean ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40" : "bg-red-500/25 text-red-200 border border-red-400/45"}`}>
                {isClean ? "Verified Clean" : critical > 0 ? "Critical Exposure" : "Credentials Exposed"}
              </span>
              <span className="font-mono text-[11px] text-on-header/60">5-Layer Local Static Scanner · Zero Raw Storage</span>
            </div>
            <h1 className="font-headline text-headline-sm text-on-header">Security Keys &amp; Exposed Credentials</h1>
            <p className="text-body-sm text-on-header/75 max-w-3xl">
              {isClean
                ? "Zero leaked API keys, database passwords, private keys, or committed .env secrets were found across this commit."
                : "Exposed credentials detected in repository files. Raw secret values are masked and never persisted — rotate compromised keys immediately and remove .env files from Git tracking."}
            </p>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {stats.map((st) => (
          <div key={st.label} className="rounded-lg bg-header-subtle/90 border border-on-header/10 px-4 py-3">
            <div className="text-[11px] font-mono uppercase tracking-wider text-on-header/65">{st.label}</div>
            <div className={`font-headline text-headline-md tabular-nums mt-0.5 ${st.tone}`}>{st.value}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function LayerFilterBar(props: {
  readonly secrets: readonly FindingRecord[];
  readonly activeLayer: string;
  readonly onLayer: (l: string) => void;
  readonly query: string;
  readonly onQuery: (q: string) => void;
}) {
  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of props.secrets) {
      const k = typeof s.evidence.detection_layer === "string" ? s.evidence.detection_layer : "";
      map[k] = (map[k] ?? 0) + 1;
    }
    return map;
  }, [props.secrets]);

  return (
    <Card className="p-3.5 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => props.onLayer("all")} className={`px-3 py-1.5 rounded-full font-mono text-xs font-medium transition-colors ${props.activeLayer === "all" ? "bg-primary text-on-primary shadow-sm" : "bg-surface text-on-surface-variant hover:text-on-surface border border-outline-variant"}`}>
          All ({props.secrets.length})
        </button>
        {DETECTION_LAYERS.map((l) => {
          const n = counts[l.key] ?? 0;
          const active = props.activeLayer === l.key;
          return (
            <button key={l.key} type="button" onClick={() => props.onLayer(active ? "all" : l.key)} className={`px-3 py-1.5 rounded-full font-mono text-xs font-medium transition-colors ${active ? "bg-primary text-on-primary shadow-sm" : n > 0 ? "bg-surface text-on-surface border border-outline-variant hover:border-primary/60" : "bg-surface/50 text-on-surface-variant/60 border border-outline-variant/60"}`}>
              {l.short} ({n})
            </button>
          );
        })}
        <div className="relative ml-auto min-w-[220px] flex-1 sm:flex-initial">
          <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input type="search" value={props.query} onChange={(e) => props.onQuery(e.target.value)} placeholder="Filter file, rule, or key…" className="w-full h-8 pl-8 pr-3 rounded-lg bg-surface-container-lowest border border-outline-variant text-xs" />
        </div>
      </div>
    </Card>
  );
}

function SecretRow({ finding, onOpenEvidence }: { readonly finding: FindingRecord; readonly onOpenEvidence: (req: EvidenceRequest) => void }) {
  const layerKey = typeof finding.evidence.detection_layer === "string" ? finding.evidence.detection_layer : "";
  const redacted = typeof finding.evidence.redacted_preview === "string" ? finding.evidence.redacted_preview : null;
  const remediation = typeof finding.evidence.remediation === "string" ? finding.evidence.remediation : null;
  const isCrit = finding.severity === "critical";

  return (
    <div className="p-4 flex flex-col lg:flex-row lg:items-start justify-between gap-4 hover:bg-surface/40 transition-colors">
      <div className="space-y-2 min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[11px] font-bold uppercase ${isCrit ? "bg-error text-on-error" : "bg-warning-container text-on-warning-container border border-warning/40"}`}>
            {finding.severity}
          </span>
          {finding.line_start ? <span className="px-2 py-0.5 rounded bg-surface border border-outline-variant font-mono text-[11px] font-semibold text-on-surface">L{finding.line_start}</span> : null}
          <span className="font-mono text-xs font-semibold text-on-surface-variant">{finding.rule_id}</span>
          {layerKey ? <Badge tone="secondary">{LAYER_META[layerKey]?.short ?? layerKey}</Badge> : null}
          {redacted ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-inverse-surface text-inverse-on-surface font-mono text-xs">
              <Lock className="w-3 h-3 text-amber-300 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-[260px]">{redacted}</span>
            </span>
          ) : null}
        </div>
        <h3 className="font-title text-title-sm text-on-surface">{finding.title}</h3>
        <p className="text-body-sm text-on-surface-variant">{finding.message}</p>
        {remediation ? (
          <div className="inline-flex items-start gap-2 px-3 py-1.5 rounded-lg bg-surface border border-outline-variant/80 text-xs text-on-surface-variant">
            <Wrench className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
            <span><strong className="text-on-surface">Recommended Fix:</strong> {remediation}</span>
          </div>
        ) : null}
      </div>
      {finding.path ? (
        <div className="shrink-0">
          <Button size="sm" variant="outline" onClick={() => onOpenEvidence({ path: finding.path!, startLine: finding.line_start ?? 1, endLine: (finding.line_end ?? finding.line_start ?? 1) + 12, title: `${finding.rule_id}: ${finding.title}` })}>
            <Code2 className="w-3.5 h-3.5" aria-hidden="true" />Inspect L{finding.line_start ?? 1}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function FileSecretGroupCard({ filePath, items, onOpenEvidence }: { readonly filePath: string; readonly items: readonly FindingRecord[]; readonly onOpenEvidence: (req: EvidenceRequest) => void }) {
  const isEnv = /(?:^|\/)\.env(?:\.|$)/i.test(filePath);
  return (
    <Card className="overflow-hidden border-outline-variant shadow-card">
      <div className="px-4 py-3 bg-surface border-b border-outline-variant flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {isEnv ? <FileWarning className="w-4 h-4 text-error shrink-0" aria-hidden="true" /> : <FileCode2 className="w-4 h-4 text-secondary shrink-0" aria-hidden="true" />}
          <span className="font-mono text-sm font-bold text-on-surface truncate">{filePath}</span>
          {isEnv ? <Badge tone="error">Tracked .env File</Badge> : null}
        </div>
        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-error">
          <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />{items.length} {items.length === 1 ? "secret" : "secrets"}
        </span>
      </div>
      <div className="divide-y divide-outline-variant/80">
        {items.map((f, idx) => <SecretRow key={f.id ?? `${f.rule_id}-${f.line_start}-${idx}`} finding={f} onOpenEvidence={onOpenEvidence} />)}
      </div>
    </Card>
  );
}

function CleanLayersGrid() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
      {DETECTION_LAYERS.map((l) => (
        <Card key={l.key} className="p-4 space-y-1.5 border-t-2 border-t-emerald-500">
          <div className="flex items-center justify-between"><span className="text-label-md font-semibold text-on-surface">{l.label}</span><CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" /></div>
          <p className="text-xs text-on-surface-variant leading-relaxed">{l.desc}</p>
        </Card>
      ))}
    </div>
  );
}

export function SecretsWorkspace({ snapshotId, secrets }: { readonly snapshotId: string; readonly secrets: readonly FindingRecord[] }) {
  const [query, setQuery] = useState("");
  const [layer, setLayer] = useState("all");
  const [evidence, setEvidence] = useState<EvidenceRequest | null>(null);

  const groupedByFile = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = secrets.filter((f) => {
      const l = typeof f.evidence.detection_layer === "string" ? f.evidence.detection_layer : "";
      return (layer === "all" || l === layer) && (!q || f.title.toLowerCase().includes(q) || f.rule_id.toLowerCase().includes(q) || (f.path ?? "").toLowerCase().includes(q));
    });
    const byFile = new Map<string, FindingRecord[]>();
    for (const f of filtered) {
      const p = f.path ?? "Repository";
      const list = byFile.get(p) ?? [];
      list.push(f);
      byFile.set(p, list);
    }
    return [...byFile.entries()].sort((a, b) => {
      const aEnv = /(?:^|\/)\.env/i.test(a[0]) ? 0 : 1;
      const bEnv = /(?:^|\/)\.env/i.test(b[0]) ? 0 : 1;
      return aEnv - bEnv || b[1].length - a[1].length || a[0].localeCompare(b[0]);
    });
  }, [secrets, query, layer]);

  return (
    <div className="space-y-5">
      <SecurityPostureHero secrets={secrets} />
      {secrets.length === 0 ? (
        <CleanLayersGrid />
      ) : (
        <>
          <LayerFilterBar secrets={secrets} activeLayer={layer} onLayer={setLayer} query={query} onQuery={setQuery} />
          {groupedByFile.length === 0 ? (
            <Card className="p-8 text-center text-body-md text-on-surface-variant">No exposed secrets match the current filter.</Card>
          ) : (
            <div className="space-y-4">
              {groupedByFile.map(([filePath, items]) => (
                <FileSecretGroupCard key={filePath} filePath={filePath} items={items} onOpenEvidence={setEvidence} />
              ))}
            </div>
          )}
        </>
      )}
      <EvidenceModal snapshotId={snapshotId} request={evidence} onClose={() => setEvidence(null)} />
    </div>
  );
}
