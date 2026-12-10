"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Code2, FileWarning, KeyRound, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import type { FindingRecord } from "@gituni/contracts";
import { Badge, Card } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import { EvidenceModal, type EvidenceRequest } from "./EvidenceModal";

const DETECTION_LAYERS = [
  { key: "provider_signature", label: "Provider Signatures", desc: "Groq, OpenAI, GitHub, AWS, Supabase, Stripe, Google, Slack, JWTs & PEM private keys (any variable name)." },
  { key: "connection_string", label: "Connection Strings & Auth URIs", desc: "PostgreSQL, MongoDB, MySQL, Redis, AMQP embedded passwords & hardcoded Bearer tokens." },
  { key: "committed_env_file", label: "Committed .env Files", desc: "Tracked .env / .env.local / .env.production files with non-placeholder private variables." },
  { key: "shannon_entropy", label: "Shannon Entropy", desc: "High-randomness string literals (H ≥ 4.25) regardless of identifier naming." },
  { key: "ast_contextual", label: "AST Hardcoded Credentials", desc: "Hardcoded string literals assigned to password/secret/token/key variables (ignores process.env)." },
] as const;

const LAYER_LABELS: Readonly<Record<string, string>> = Object.fromEntries(DETECTION_LAYERS.map((l) => [l.key, l.label]));

function SecretSummaryGrid({ secrets }: { readonly secrets: readonly FindingRecord[] }) {
  const critical = secrets.filter((s) => s.severity === "critical").length;
  const high = secrets.filter((s) => s.severity === "high").length;
  const envExposed = secrets.filter((s) => s.evidence.detection_layer === "committed_env_file").length;
  const hardcoded = secrets.length - envExposed;

  const tiles = [
    { label: "Total Exposed", value: secrets.length, icon: KeyRound, accent: secrets.length > 0 ? "text-error" : "text-emerald-600 dark:text-emerald-400" },
    { label: "Critical Keys / URIs", value: critical, icon: ShieldAlert, accent: critical > 0 ? "text-error" : "text-on-surface" },
    { label: "Committed .env Vars", value: envExposed, icon: FileWarning, accent: envExposed > 0 ? "text-warning" : "text-on-surface" },
    { label: "Hardcoded / High", value: Math.max(high, hardcoded), icon: ShieldCheck, accent: "text-secondary" },
  ] as const;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {tiles.map(({ label, value, icon: Icon, accent }) => (
        <Card key={label} className="p-4 flex items-center justify-between gap-3">
          <div>
            <span className="text-label-sm text-on-surface-variant block">{label}</span>
            <span className={`font-headline text-headline-lg tabular-nums ${accent}`}>{value}</span>
          </div>
          <span className="w-10 h-10 rounded-lg bg-surface flex items-center justify-center border border-outline-variant">
            <Icon className={`w-5 h-5 ${accent}`} aria-hidden="true" />
          </span>
        </Card>
      ))}
    </div>
  );
}

function CleanSecurityCard() {
  return (
    <Card className="p-6 border-emerald-500/40 bg-emerald-500/5 space-y-4">
      <div className="flex items-start gap-3">
        <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <h2 className="font-title text-title-md text-on-surface">No Exposed Secrets or Credentials Detected</h2>
          <p className="text-body-sm text-on-surface-variant">
            All tracked source files, configs, and environment files in this commit passed GitUni’s 5-layer local static secret scan with zero leaked keys, passwords, or private `.env` values.
          </p>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {DETECTION_LAYERS.map((l) => (
          <div key={l.key} className="p-3 rounded-lg bg-surface-container-lowest border border-outline-variant/80 space-y-1">
            <div className="text-label-sm font-semibold text-on-surface">{l.label}</div>
            <p className="text-[11px] leading-relaxed text-on-surface-variant">{l.desc}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}

function SecretFindingItem({ finding, onOpenEvidence }: { readonly finding: FindingRecord; readonly onOpenEvidence: (req: EvidenceRequest) => void }) {
  const layerKey = typeof finding.evidence.detection_layer === "string" ? finding.evidence.detection_layer : "";
  const redacted = typeof finding.evidence.redacted_preview === "string" ? finding.evidence.redacted_preview : null;
  const remediation = typeof finding.evidence.remediation === "string" ? finding.evidence.remediation : null;
  return (
    <Card className="p-4 border-l-4 border-l-error space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="error">{finding.severity}</Badge>
            <span className="font-mono text-label-sm text-on-surface-variant">{finding.rule_id}</span>
            {layerKey ? <Badge tone="secondary">{LAYER_LABELS[layerKey] ?? layerKey}</Badge> : null}
            {redacted ? <Badge tone="neutral" mono>{redacted}</Badge> : null}
          </div>
          <h3 className="font-title text-title-sm text-on-surface">{finding.title}</h3>
        </div>
        {finding.path ? (
          <Button size="sm" variant="outline" onClick={() => onOpenEvidence({ path: finding.path!, startLine: finding.line_start ?? 1, endLine: (finding.line_end ?? finding.line_start ?? 1) + 12, title: `${finding.rule_id}: ${finding.title}` })}>
            <Code2 className="w-3.5 h-3.5" aria-hidden="true" />View Code Proof
          </Button>
        ) : null}
      </div>
      <p className="text-body-sm text-on-surface-variant">{finding.message}</p>
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-label-sm">
        <span className="font-mono text-on-surface">{finding.path}{finding.line_start ? `:${finding.line_start}` : ""}</span>
        {remediation ? <span className="text-on-surface-variant">Fix: {remediation}</span> : null}
      </div>
    </Card>
  );
}

export function SecretsWorkspace({ snapshotId, secrets }: { readonly snapshotId: string; readonly secrets: readonly FindingRecord[] }) {
  const [query, setQuery] = useState("");
  const [layer, setLayer] = useState("all");
  const [evidence, setEvidence] = useState<EvidenceRequest | null>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return secrets.filter((f) => {
      const l = typeof f.evidence.detection_layer === "string" ? f.evidence.detection_layer : "";
      const matchLayer = layer === "all" || l === layer;
      const matchQuery = !q || f.title.toLowerCase().includes(q) || f.rule_id.toLowerCase().includes(q) || (f.path ?? "").toLowerCase().includes(q);
      return matchLayer && matchQuery;
    });
  }, [secrets, query, layer]);

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="font-headline text-headline-sm text-on-surface">Security Keys &amp; Exposed Credentials</h1>
        <p className="text-body-sm text-on-surface-variant">
          Local 5-layer static detection for leaked API keys, database passwords, private keys, and committed <code className="font-mono">.env</code> files. Raw secrets are masked and never stored.
        </p>
      </div>
      <SecretSummaryGrid secrets={secrets} />
      {secrets.length === 0 ? (
        <CleanSecurityCard />
      ) : (
        <>
          <Card className="p-3.5 flex flex-wrap items-center gap-3 bg-surface/50">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by file path, rule ID (e.g. SEC-GROQ-KEY), or title…" className="w-full h-9 pl-9 pr-3 rounded bg-surface-container-lowest border border-outline-variant text-body-sm" />
            </div>
            <select aria-label="Detection layer filter" value={layer} onChange={(e) => setLayer(e.target.value)} className="h-9 px-2.5 rounded bg-surface-container-lowest border border-outline-variant text-body-sm">
              <option value="all">All 5 detection layers</option>
              {DETECTION_LAYERS.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
            </select>
            <span className="text-label-sm font-mono text-on-surface-variant ml-auto">{visible.length} exposed</span>
          </Card>
          <div className="space-y-3">
            {visible.map((f, i) => <SecretFindingItem key={f.id ?? `${f.rule_id}-${f.path}-${i}`} finding={f} onOpenEvidence={setEvidence} />)}
          </div>
        </>
      )}
      <EvidenceModal snapshotId={snapshotId} request={evidence} onClose={() => setEvidence(null)} />
    </div>
  );
}
