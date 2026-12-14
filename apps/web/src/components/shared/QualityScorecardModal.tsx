"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Award, CheckCircle2, AlertTriangle, Gauge, OctagonAlert, RefreshCw, ShieldCheck, Sparkles, TrendingUp, X } from "lucide-react";
import type { QualityGrade, QualityParameterRow, QualityScorecard } from "@gituni/contracts";
import { Badge, Card } from "@/components/ui/Primitives";

interface QualityScoreApiResponse {
  readonly snapshotId: string;
  readonly repositoryName: string;
  readonly commitSha: string;
  readonly branch: string;
  readonly overallScore: number;
  readonly grade: QualityGrade;
  readonly gradeLabel: "Good" | "Average" | "Bad";
  readonly scorecard: QualityScorecard;
  readonly aiSummary: string;
  readonly aiModel: string;
  readonly fromCache?: boolean;
  readonly summaryGeneratedAt?: string | null;
}

const CLIENT_SCORE_CACHE = new Map<string, QualityScoreApiResponse>();

function gradeTheme(grade: QualityGrade) {
  if (grade === "good") return { pill: "bg-success text-on-success", ring: "border-success/30 bg-success-container/50 text-on-success-container", Icon: Award };
  if (grade === "average") return { pill: "bg-warning text-on-warning", ring: "border-warning/30 bg-warning-container/60 text-on-warning-container", Icon: AlertTriangle };
  return { pill: "bg-error text-on-error", ring: "border-error/30 bg-error-container/60 text-on-error-container", Icon: OctagonAlert };
}

function StatusCell({ row }: { readonly row: QualityParameterRow }) {
  if (row.exempt) return <Badge tone="neutral">Excluded from score</Badge>;
  const barColor = row.status === "optimal" ? "bg-success" : row.status === "acceptable" ? "bg-warning" : "bg-error";
  const tone = row.status === "optimal" ? "success" : row.status === "acceptable" ? "warning" : "error";
  return (
    <div className="space-y-1 min-w-[125px]">
      <div className="flex items-center justify-between gap-1.5">
        <span className="font-mono text-mono-sm font-semibold text-on-surface">{row.exempt ? "—" : `${row.subScore}/100`}</span>
        <Badge tone={tone}>{row.status}</Badge>
      </div>
      <div className="h-1.5 w-full rounded-full bg-surface-container-high overflow-hidden">
        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${row.exempt ? 0 : row.subScore}%` }} />
      </div>
    </div>
  );
}

function ScorecardHeader({ data, onClose }: { readonly data: QualityScoreApiResponse | null; readonly onClose: () => void }) {
  const theme = gradeTheme(data?.grade ?? "good");
  return (
    <div className="px-6 py-4 bg-primary text-on-primary flex flex-wrap items-center justify-between gap-4">
      <div className="space-y-0.5 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-label text-label-sm uppercase tracking-wider text-on-primary/80">Static Analysis Quality Scorecard</span>
          {data ? <span className="font-mono text-mono-sm px-2 py-0.5 rounded bg-primary-container text-on-primary-container">{data.branch} @ {data.commitSha.slice(0, 7)}</span> : null}
        </div>
        <h2 className="font-headline text-title-lg text-on-primary truncate">{data?.repositoryName ?? "Loading repository scorecard…"}</h2>
      </div>
      <div className="flex items-center gap-3">
        {data ? (
          <div className="flex items-center gap-2.5 px-3.5 py-1.5 rounded-lg bg-surface-container-lowest text-on-surface shadow-sm">
            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label text-label-md font-semibold ${theme.pill}`}>
              <theme.Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {data.gradeLabel}
            </span>
            <span className="font-headline text-headline-sm text-primary tabular-nums">{data.overallScore}<span className="text-body-sm text-on-surface-variant">/100</span></span>
          </div>
        ) : null}
        <button type="button" onClick={onClose} aria-label="Close quality scorecard" className="w-8 h-8 rounded-lg bg-primary-container text-on-primary flex items-center justify-center hover:bg-surface-container-lowest hover:text-primary transition-colors">
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

const SUMMARY_SECTIONS = [
  {
    label: "1. Verdict Breakdown",
    pillCls: "bg-primary text-on-primary",
    cardCls: "border-primary/25 bg-primary/[0.04]",
    Icon: Gauge,
  },
  {
    label: "2. Key Strengths",
    pillCls: "bg-success text-on-success",
    cardCls: "border-success/25 bg-success-container/35",
    Icon: ShieldCheck,
  },
  {
    label: "3. Priority Improvements",
    pillCls: "bg-warning text-on-warning",
    cardCls: "border-warning/30 bg-warning-container/40",
    Icon: TrendingUp,
  },
] as const;

function AiExecutiveSummary({ summary, model, fromCache, regenerating, onRegenerate }: { readonly summary: string; readonly model: string; readonly fromCache?: boolean; readonly regenerating: boolean; readonly onRegenerate: () => void }) {
  const rawParagraphs = summary.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const paragraphs = rawParagraphs.length >= 2
    ? rawParagraphs
    : summary.split(/\n+/).map((p) => p.trim()).filter(Boolean);

  return (
    <div className="p-4 rounded-xl border border-primary/20 bg-surface space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-title text-title-sm text-primary">
          <Sparkles className="w-4 h-4 text-secondary" aria-hidden="true" />
          AI Architecture &amp; Quality Summary
        </span>
        <div className="flex items-center gap-2">
          {fromCache ? <Badge tone="success">Saved</Badge> : null}
          <Badge tone="secondary" mono>{model}</Badge>
          <button
            type="button"
            disabled={regenerating}
            onClick={onRegenerate}
            title="Generate a fresh AI summary with new wording and save it to database"
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-outline-variant bg-surface-container-lowest font-mono text-[11px] font-semibold text-on-surface hover:border-primary hover:text-primary disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-3 h-3 ${regenerating ? "animate-spin" : ""}`} aria-hidden="true" />
            {regenerating ? "Regenerating…" : "Regenerate"}
          </button>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3">
        {paragraphs.map((text, idx) => {
          const section = SUMMARY_SECTIONS[Math.min(idx, SUMMARY_SECTIONS.length - 1)]!;
          const SectionIcon = section.Icon;
          return (
            <div key={idx} className={`p-3.5 rounded-lg border space-y-2 ${section.cardCls}`}>
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-label text-label-sm font-semibold shadow-xs ${section.pillCls}`}>
                <SectionIcon className="w-3.5 h-3.5" aria-hidden="true" />
                {idx < SUMMARY_SECTIONS.length ? section.label : "Additional Notes"}
              </span>
              <p className="text-body-md text-on-surface leading-relaxed">{text}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MetricTableRow({ row }: { readonly row: QualityParameterRow }) {
  return (
    <tr className="hover:bg-surface/60 transition-colors">
      <td className="py-3 px-3.5 align-top">
        <div className="font-title text-title-sm text-on-surface">{row.name}</div>
        <span className="text-label-sm text-on-surface-variant">{row.category}</span>
      </td>
      <td className="py-3 px-3.5 align-top max-w-xs">
        <div className="font-medium text-on-surface inline-flex items-center gap-1">
          <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" aria-hidden="true" />
          <span>Healthy: {row.normalRange}</span>
        </div>
        <div className="text-label-sm text-on-surface-variant mt-0.5">{row.source} · Poor: {row.poorThreshold}</div>
      </td>
      <td className="py-3 px-3.5 align-top font-mono text-mono-sm text-on-surface whitespace-nowrap">{row.measuredDisplay}</td>
      <td className="py-3 px-3.5 align-top"><StatusCell row={row} /></td>
      <td className="py-3 px-3.5 align-top text-right font-mono text-mono-sm text-on-surface-variant whitespace-nowrap">
        {row.exempt ? "0% (exempt)" : `${row.weightPercent}%`}
      </td>
      <td className="py-3 px-3.5 align-top text-right font-mono text-mono-sm font-semibold text-primary whitespace-nowrap">
        {row.exempt ? "—" : `${row.weightedPoints.toFixed(1)} / ${row.weightPercent}`}
      </td>
    </tr>
  );
}

function WeightedMetricsTable({ scorecard }: { readonly scorecard: QualityScorecard }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-outline-variant bg-surface-container-lowest">
      <table className="w-full text-left border-collapse text-body-sm">
        <thead>
          <tr className="border-b border-outline-variant bg-surface text-label-sm uppercase tracking-wider text-on-surface-variant">
            <th className="py-3 px-3.5">Metric &amp; Category</th>
            <th className="py-3 px-3.5">Reference &amp; GitUni target</th>
            <th className="py-3 px-3.5">Repo Value</th>
            <th className="py-3 px-3.5">Sub-Score</th>
            <th className="py-3 px-3.5 text-right">Weight</th>
            <th className="py-3 px-3.5 text-right">Contribution</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant/70">
          {scorecard.parameters.map((row) => <MetricTableRow key={row.key} row={row} />)}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-outline-variant bg-surface font-semibold">
            <td colSpan={4} className="py-3 px-3.5 text-body-sm text-on-surface-variant">
              Grading Scale: <span className="text-success font-semibold">Good (75–100)</span> · <span className="text-warning font-semibold">Average (50–74)</span> · <span className="text-error font-semibold">Bad (1–49)</span>
            </td>
            <td className="py-3 px-3.5 text-right font-mono text-mono-sm text-on-surface">100%</td>
            <td className="py-3 px-3.5 text-right font-headline text-title-md text-primary">{scorecard.overallScore} / 100</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function fetchScore(snapshotId: string, scoreToken: string | undefined, regenerate: boolean) {
  const url = `/api/analyses/${snapshotId}/quality-score`;
  if (!scoreToken) return regenerate ? fetch(url, { method: "POST" }) : fetch(url);
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scoreToken, regenerate }),
  });
}

function useQualityScoreData(snapshotId: string, scoreToken?: string) {
  const [data, setData] = useState<QualityScoreApiResponse | null>(() => CLIENT_SCORE_CACHE.get(snapshotId) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);

  useEffect(() => {
    const cached = CLIENT_SCORE_CACHE.get(snapshotId);
    if (cached) { setData(cached); return; }
    let cancelled = false;
    fetchScore(snapshotId, scoreToken, false)
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as QualityScoreApiResponse & { readonly message?: string };
        if (cancelled) return;
        if (!res.ok || !body.scorecard) setError(body.message ?? "Could not load quality scorecard.");
        else { CLIENT_SCORE_CACHE.set(snapshotId, body); setData(body); }
      })
      .catch(() => { if (!cancelled) setError("Network error while loading quality scorecard."); });
    return () => { cancelled = true; };
  }, [snapshotId, scoreToken]);

  async function regenerate() {
    setRegenerating(true);
    try {
      const res = await fetchScore(snapshotId, scoreToken, true);
      const body = (await res.json().catch(() => ({}))) as QualityScoreApiResponse & { readonly message?: string };
      if (res.ok && body.scorecard) { CLIENT_SCORE_CACHE.set(snapshotId, body); setData(body); }
    } finally {
      setRegenerating(false);
    }
  }

  return { data, error, regenerating, regenerate };
}

export function QualityScorecardModal({ snapshotId, scoreToken, onClose }: { readonly scoreToken?: string; readonly snapshotId: string; readonly onClose: () => void }) {
  const { data, error, regenerating, regenerate } = useQualityScoreData(snapshotId, scoreToken);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prevOverflow; window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label="Repository quality scorecard">
      <div className="w-full max-w-5xl max-h-[90vh] rounded-xl bg-surface-container-lowest shadow-elevated overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
        <ScorecardHeader data={data} onClose={onClose} />
        <div className="p-6 overflow-y-auto space-y-5">
          {error ? <Card className="p-6 text-center text-error">{error}</Card> : null}
          {!data && !error ? <Card className="p-10 text-center text-on-surface-variant">Evaluating weighted static-analysis benchmarks &amp; generating AI summary…</Card> : null}
          {data ? <><AiExecutiveSummary summary={data.aiSummary} model={data.aiModel} fromCache={data.fromCache} regenerating={regenerating} onRegenerate={() => { void regenerate(); }} /><WeightedMetricsTable scorecard={data.scorecard} /></> : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
