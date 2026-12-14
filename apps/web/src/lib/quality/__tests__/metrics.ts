import type { RepoMetricsSummary } from "@gituni/contracts";

export function makeHealthyMetrics(overrides: Partial<RepoMetricsSummary> = {}): RepoMetricsSummary {
  return {
    totalLoc: 5000,
    totalSloc: 4200,
    avgCc: 3.2,
    maxCc: 8,
    avgCognitive: 4.1,
    avgMi: 78.5,
    commentRatio: 0.18,
    duplicationRatio: 0.012,
    anyCount: 2,
    tsStrict: true,
    filesOver300Loc: 1,
    cycleCount: 0,
    longestDependencyChain: 5,
    techDebtRatioEst: 2.4,
    techDebtRating: "A",
    folderCohesionAvg: 0.8,
    findingsBySeverity: { info: 2, low: 1, medium: 0, high: 0, critical: 0 },
    ...overrides,
  };
}
