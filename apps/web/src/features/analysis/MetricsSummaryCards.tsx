import type { RepoMetricsSummary } from "@gituni/contracts";
import { Badge, Card, type BadgeTone } from "@/components/ui/Primitives";

export interface MetricsSummaryCardsProps {
  readonly metrics: RepoMetricsSummary;
  readonly analyzedFiles: number;
  readonly skippedFiles: number;
  readonly parseFailures: number;
}

interface TileSpec {
  readonly label: string;
  readonly value: string;
  readonly sub: string;
  readonly badge?: { readonly text: string; readonly tone: BadgeTone };
}

function miTone(mi: number): BadgeTone {
  return mi >= 20 ? "success" : mi >= 10 ? "warning" : "error";
}

function debtTone(rating: RepoMetricsSummary["techDebtRating"]): BadgeTone {
  return rating === "A" || rating === "B" ? "success" : rating === "C" ? "warning" : "error";
}

function buildTiles(props: MetricsSummaryCardsProps): readonly TileSpec[] {
  const { metrics, analyzedFiles, skippedFiles, parseFailures } = props;
  const dupPct = (metrics.duplicationRatio * 100).toFixed(2);
  const commentPct = (metrics.commentRatio * 100).toFixed(1);
  const cohesion = metrics.folderCohesionAvg !== null ? `${(metrics.folderCohesionAvg * 100).toFixed(1)}%` : "N/A";

  return [
    { label: "Codebase Size", value: `${metrics.totalSloc.toLocaleString()} SLOC`, sub: `${analyzedFiles} files · ${metrics.totalLoc.toLocaleString()} LOC (${skippedFiles} skipped, ${parseFailures} errs)` },
    { label: "Complexity (CC / Cog)", value: `${metrics.avgCc} avg / ${metrics.maxCc} max`, sub: `Cognitive avg ${metrics.avgCognitive} · ${metrics.filesOver300Loc} files > 300 LOC`, badge: { text: metrics.maxCc >= 25 ? "High CC" : metrics.maxCc >= 15 ? "Moderate" : "Clean", tone: metrics.maxCc >= 25 ? "error" : metrics.maxCc >= 15 ? "warning" : "success" } },
    { label: "Maintainability Index", value: `${metrics.avgMi} / 100`, sub: `VS bands: ≥20 green · Comments ${commentPct}%`, badge: { text: metrics.avgMi >= 20 ? "Green" : metrics.avgMi >= 10 ? "Yellow" : "Red", tone: miTone(metrics.avgMi) } },
    { label: "Duplication", value: `${dupPct}%`, sub: "Sonar way gate ≤ 3.0% (10-line clones)", badge: { text: metrics.duplicationRatio <= 0.03 ? "Pass" : "Over 3%", tone: metrics.duplicationRatio <= 0.03 ? "success" : "warning" } },
    { label: "Circular Dependencies", value: String(metrics.cycleCount), sub: `Longest dependency chain: ${metrics.longestDependencyChain} hops`, badge: { text: metrics.cycleCount === 0 ? "Acyclic" : "Cycles", tone: metrics.cycleCount === 0 ? "success" : "error" } },
    { label: "TypeScript Hygiene", value: `${metrics.anyCount} any`, sub: metrics.tsStrict ? "tsconfig strict: true" : "tsconfig strict: false", badge: { text: metrics.tsStrict && metrics.anyCount === 0 ? "Strict" : "Review", tone: metrics.tsStrict && metrics.anyCount === 0 ? "success" : "warning" } },
    { label: "Tech Debt Ratio", value: `${metrics.techDebtRating} (${metrics.techDebtRatioEst}%)`, sub: "SQALE remediation estimate (A ≤5%, B ≤10%)", badge: { text: "≈ Estimated", tone: debtTone(metrics.techDebtRating) } },
    { label: "Folder Cohesion", value: cohesion, sub: "Internal vs cross-folder import ratio", badge: { text: "Proxy", tone: "secondary" } },
  ];
}

function valueToneClass(tone: BadgeTone | undefined): string {
  if (tone === "success") return "text-success";
  if (tone === "warning") return "text-warning";
  if (tone === "error") return "text-error";
  return "text-primary";
}

export function MetricsSummaryCards(props: MetricsSummaryCardsProps) {
  const tiles = buildTiles(props);
  return (
    <section aria-label="Repository metrics summary" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
      {tiles.map((t) => (
        <Card key={t.label} interactive className="p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-on-surface-variant uppercase tracking-wider">{t.label}</span>
            {t.badge ? <Badge tone={t.badge.tone}>{t.badge.text}</Badge> : null}
          </div>
          <div>
            <div className={`font-headline text-headline-lg tabular-nums ${valueToneClass(t.badge?.tone)}`}>{t.value}</div>
            <p className="text-body-sm text-on-surface-variant mt-1 leading-relaxed">{t.sub}</p>
          </div>
        </Card>
      ))}
    </section>
  );
}
