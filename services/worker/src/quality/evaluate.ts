import type {
  QualityGrade,
  QualityParameterCategory,
  QualityParameterRow,
  QualityParameterStatus,
  QualityScorecard,
  RepoMetricsSummary,
} from "@gituni/contracts";

export const QUALITY_EVALUATOR_VERSION = "1.2.1";

export interface EvaluateQualityInput {
  readonly repoMetrics: RepoMetricsSummary;
  readonly repoVector?: Readonly<Record<string, number>> | null;
  readonly analyzedFileCount?: number;
  readonly tooSmall?: boolean;
}

interface RawSpec {
  readonly key: string;
  readonly name: string;
  readonly category: QualityParameterCategory;
  readonly source: string;
  readonly normalRange: string;
  readonly poorThreshold: string;
  readonly measuredDisplay: string;
  readonly rawValue: number;
  readonly subScore: number;
  readonly baseWeightPercent: number;
  readonly exempt?: boolean;
}

function clamp100(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, Math.round(val)));
}

function interpolatedScore(distance: number, span: number): number {
  // Scale before dividing to avoid losing a half point (B06: 19.9 / 20).
  // Normalize only floating-point noise at the integer rounding boundary.
  const score = (distance * 100) / span;
  const half = Math.floor(score) + 0.5;
  const tolerance = 4 * Number.EPSILON * Math.max(1, score);
  return clamp100(Math.abs(score - half) <= tolerance ? half : score);
}

export function scoreLowerIsBetter(value: number, healthyMax: number, poorMin: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= healthyMax) return 100;
  if (value >= poorMin) return 0;
  return interpolatedScore(poorMin - value, poorMin - healthyMax);
}

export function scoreHigherIsBetter(value: number, healthyMin: number, poorMax: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value >= healthyMin) return 100;
  if (value <= poorMax) return 0;
  return interpolatedScore(value - poorMax, healthyMin - poorMax);
}

function classifyStatus(subScore: number): QualityParameterStatus {
  if (subScore >= 80) return "optimal";
  if (subScore >= 50) return "acceptable";
  return "critical";
}

function classifyGrade(score: number): { readonly grade: QualityGrade; readonly gradeLabel: "Good" | "Average" | "Bad" } {
  if (score >= 75) return { grade: "good", gradeLabel: "Good" };
  if (score >= 50) return { grade: "average", gradeLabel: "Average" };
  return { grade: "bad", gradeLabel: "Bad" };
}

function buildArchitectureAndComplexitySpecs(m: RepoMetricsSummary, rv: Readonly<Record<string, number>>): readonly RawSpec[] {
  const violTotal = Math.round(rv.violation_total ?? 0);
  const depEdges = Math.round(rv.dependency_edge_count ?? 0);
  const hasEdges = depEdges > 0 && Number.isFinite(rv.violation_total);
  const rawViolPct = hasEdges ? (violTotal / depEdges) * 100 : 0;
  const violPct = Number(Math.min(100, Math.max(0, rawViolPct)).toFixed(2));
  const hasCycleRatio = Number.isFinite(rv.files_in_cycles_ratio) && (m.cycleCount === 0 || Number(rv.files_in_cycles_ratio) > 0);
  const rawCyclePct = hasCycleRatio ? Number(rv.files_in_cycles_ratio) * 100 : 0;
  const cyclePct = Number(Math.min(100, Math.max(0, rawCyclePct)).toFixed(2));
  const violLabel = violTotal === 1 ? "1 flagged edge" : `${violTotal} flagged edges`;
  const cycleLabel = m.cycleCount === 1 ? "1 cycle" : `${m.cycleCount} cycles`;
  return [
    {
      key: "layer_violations", name: "Flagged layer dependencies (including reviews)", category: "Architecture",
      source: "Robert C. Martin — Clean Architecture (2017)", normalRange: "0% flagged edges", poorThreshold: "≥ 15% flagged edges",
      exempt: !hasEdges, measuredDisplay: hasEdges ? `${violPct}% (${violLabel})` : "No measured edge ratio", rawValue: violPct, subScore: scoreLowerIsBetter(violPct, 0, 15), baseWeightPercent: 16,
    },
    {
      key: "circular_dependencies", name: "Circular Dependency Ratio", category: "Coupling",
      source: "Robert C. Martin — Acyclic Dependencies Principle / Tarjan SCC", normalRange: "0% files in cycles (0 cycles)", poorThreshold: "≥ 15% files in cycles",
      exempt: !hasCycleRatio, measuredDisplay: hasCycleRatio ? `${cyclePct}% (${cycleLabel})` : `${cycleLabel} (ratio unavailable)`, rawValue: cyclePct, subScore: scoreLowerIsBetter(cyclePct, 0, 15), baseWeightPercent: 14,
    },
    {
      key: "cyclomatic_complexity", name: "Cyclomatic Complexity (Avg CC)", category: "Complexity",
      source: "McCabe (1976) / NIST SP 500-235", normalRange: "≤ 5.0 avg CC (unit limit ≤ 10)", poorThreshold: "≥ 15.0 avg CC",
      measuredDisplay: `${Number(m.avgCc.toFixed(2))} (max ${m.maxCc})`, rawValue: m.avgCc, subScore: scoreLowerIsBetter(m.avgCc, 5.0, 15.0), baseWeightPercent: 13,
    },
    {
      key: "cognitive_complexity", name: "Cognitive Complexity (Avg)", category: "Complexity",
      source: "G. Ann Campbell — SonarSource Rule S3776 (2018)", normalRange: "≤ 6.0 avg (unit limit ≤ 15)", poorThreshold: "≥ 18.0 avg",
      measuredDisplay: `${Number(m.avgCognitive.toFixed(2))}`, rawValue: m.avgCognitive, subScore: scoreLowerIsBetter(m.avgCognitive, 6.0, 18.0), baseWeightPercent: 12,
    },
    {
      key: "maintainability_index", name: "Maintainability Index (mean of file estimates)", category: "Maintainability",
      source: "Oman & Hagemeister (1992) / Microsoft VS Code Metrics", normalRange: "≥ 65 / 100 (VS Green ≥ 20)", poorThreshold: "≤ 20 / 100",
      measuredDisplay: `${Number(m.avgMi.toFixed(1))} / 100`, rawValue: m.avgMi, subScore: scoreHigherIsBetter(m.avgMi, 65.0, 20.0), baseWeightPercent: 11,
    },
  ];
}

function buildModularityAndHygieneSpecs(
  m: RepoMetricsSummary,
  rv: Readonly<Record<string, number>>,
  fileCount: number,
  tooSmall: boolean,
): readonly RawSpec[] {
  const modularities = [rv.modularity_q_folder, rv.modularity_q_community].filter((v): v is number => Number.isFinite(v));
  const modQ = modularities.length ? Number(Math.max(...modularities).toFixed(3)) : 0;
  const debtPct = Number(m.techDebtRatioEst.toFixed(2));
  const dupPct = Number((m.duplicationRatio * 100).toFixed(2));
  const over300Ratio = rv.files_over_300_loc_ratio ?? (fileCount > 0 ? m.filesOver300Loc / fileCount : 0);
  const over300Pct = Number((over300Ratio * 100).toFixed(1));
  const godCount = Math.round(rv.god_module_count ?? 0);
  const sizeSub = clamp100(scoreLowerIsBetter(over300Pct, 5.0, 30.0) - Math.min(40, godCount * 15));
  const anyPerKloc = Number((rv.any_per_kloc ?? (m.totalLoc > 0 ? (m.anyCount / m.totalLoc) * 1000 : 0)).toFixed(2));
  const tsSub = clamp100((m.tsStrict ? 40 : 0) + scoreLowerIsBetter(anyPerKloc, 2.0, 25.0) * 0.6);

  return [
    {
      key: "structural_modularity", name: "Structural Modularity (Q)", category: "Modularity",
      source: "Newman & Girvan (2004) — Network Modularity Q", normalRange: "Q ≥ 0.35 (GitUni target)", poorThreshold: "Q ≤ 0.05",
      measuredDisplay: !modularities.length ? "Q unavailable" : tooSmall ? `Q = ${modQ} (<15 files exempt)` : `Q = ${modQ}`, rawValue: modQ,
      subScore: tooSmall ? 100 : scoreHigherIsBetter(modQ, 0.35, 0.05), baseWeightPercent: 10, exempt: tooSmall || !modularities.length,
    },
    {
      key: "technical_debt", name: "Estimated Technical Debt Ratio", category: "Maintainability",
      source: "SQALE Method (Letouzey, 2012) / SonarQube Rating A", normalRange: "≤ 5.0% (SQALE Grade A)", poorThreshold: "≥ 25.0% (Grade D/E)",
      measuredDisplay: `${debtPct}% (Grade ${m.techDebtRating})`, rawValue: debtPct, subScore: scoreLowerIsBetter(debtPct, 5.0, 25.0), baseWeightPercent: 8,
    },
    {
      key: "code_duplication", name: "Code Duplication Ratio", category: "Duplication",
      source: "GitUni normalized 10-line clone windows", normalRange: "≤ 3.0% duplicated lines", poorThreshold: "≥ 15.0% duplicated lines",
      measuredDisplay: `${dupPct}%`, rawValue: dupPct, subScore: scoreLowerIsBetter(dupPct, 3.0, 15.0), baseWeightPercent: 7,
    },
    {
      key: "file_size_hygiene", name: "File Size & God-Module Hygiene", category: "Modularity",
      source: "SIG 'Building Maintainable Software' (O'Reilly, 2016)", normalRange: "≤ 5% files > 300 LOC & 0 God modules", poorThreshold: "≥ 30% oversized files",
      measuredDisplay: `${over300Pct}% >300 LOC, ${godCount} God`, rawValue: over300Pct, subScore: sizeSub, baseWeightPercent: 5,
    },
    {
      key: "typescript_safety", name: "TypeScript Safety Hygiene", category: "Type Safety",
      source: "TypeScript Strict Mode & @typescript-eslint", normalRange: "strict: true & ≤ 2 any / KLOC", poorThreshold: "strict: false & ≥ 25 any / KLOC",
      measuredDisplay: `${m.tsStrict ? "strict" : "non-strict"}, ${anyPerKloc} any/KLOC`, rawValue: anyPerKloc, subScore: tsSub, baseWeightPercent: 4,
    },
  ];
}

export function evaluateQualityScorecard(input: EvaluateQualityInput): QualityScorecard {
  const rv = input.repoVector ?? {};
  const tooSmall = Boolean(input.tooSmall);
  const fileCount = input.analyzedFileCount ?? Math.round(rv.file_count ?? 0);
  const specs = [
    ...buildArchitectureAndComplexitySpecs(input.repoMetrics, rv),
    ...buildModularityAndHygieneSpecs(input.repoMetrics, rv, fileCount, tooSmall),
  ];

  const activeWeightSum = specs.reduce((s, p) => s + (p.exempt ? 0 : p.baseWeightPercent), 0);
  const parameters: QualityParameterRow[] = specs.map((p) => {
    const effWeight = p.exempt || activeWeightSum <= 0 ? 0 : Number(((p.baseWeightPercent / activeWeightSum) * 100).toFixed(2));
    const weightedPoints = Number(((effWeight / 100) * p.subScore).toFixed(2));
    return {
      key: p.key, name: p.name, category: p.category, source: p.source,
      normalRange: p.normalRange, poorThreshold: p.poorThreshold, measuredDisplay: p.measuredDisplay,
      rawValue: p.rawValue, subScore: p.subScore, baseWeightPercent: p.baseWeightPercent,
      weightPercent: effWeight, weightedPoints, status: classifyStatus(p.subScore), exempt: p.exempt,
    };
  });

  const rawTotal = specs.reduce((sum, p) => sum + (p.exempt ? 0 : p.baseWeightPercent * p.subScore), 0) / activeWeightSum;
  const overallScore = Math.max(1, Math.min(100, Math.round(rawTotal)));
  const { grade, gradeLabel } = classifyGrade(overallScore);

  return {
    overallScore,
    grade,
    gradeLabel,
    tooSmall,
    evaluatorVersion: QUALITY_EVALUATOR_VERSION,
    parameters,
  };
}
