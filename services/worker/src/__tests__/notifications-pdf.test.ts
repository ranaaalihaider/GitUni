import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { RepoReportEmailPayload } from "@gituni/contracts";
import { evaluateQualityScorecard } from "../quality/evaluate.ts";
import { generateWorkerRepoReportPdf } from "../notifications/report-pdf.ts";

describe("Worker Repository Alert PDF Report Generator", () => {
  it("generates a valid %PDF- binary buffer with complete repo stats & scorecard", async () => {
    const scorecard = evaluateQualityScorecard({
      repoMetrics: {
        totalLoc: 2400, totalSloc: 2100, avgCc: 2.5, maxCc: 9, avgCognitive: 2.1, avgMi: 74.5,
        commentRatio: 0.12, duplicationRatio: 0.012, anyCount: 0, tsStrict: true, filesOver300Loc: 0,
        cycleCount: 0, longestDependencyChain: 4, techDebtRatioEst: 0.028, techDebtRating: "A",
        folderCohesionAvg: 0.72, findingsBySeverity: { info: 0, low: 0, medium: 2, high: 1, critical: 0 },
      },
      repoVector: { violation_total: 0, dependency_edge_count: 35, files_in_cycles_ratio: 0, modularity_q: 0.48 },
      analyzedFileCount: 24,
    });

    const payload: RepoReportEmailPayload = {
      repositoryFullName: "acme/gituni-app",
      branch: "main",
      commitSha: "abcdef1234567890",
      commitMessage: "feat: add checkout validation",
      analyzedAt: new Date().toISOString(),
      recipientName: "Ahmad Ali",
      recipientRole: "Team Lead",
      recipientEmail: "ahmad@example.com",
      triggeredRules: [
        { key: "score_above", label: "Score ≥ 70", detail: `Quality score reached ${scorecard.overallScore}/100`, severity: "positive" },
      ],
      isTest: false,
      scorecard,
      summary: {
        totalFiles: 24, analyzedFiles: 24, totalLoc: 2400, totalSloc: 2100,
        secretCount: 0, layerViolationCount: 0, cycleCount: 0, totalFindings: 3,
        findingsBySeverity: { info: 0, low: 0, medium: 2, high: 1, critical: 0 },
        avgCc: 2.5, avgCognitive: 2.1, avgMi: 74.5, techDebtRatio: 2.8, duplicationRatio: 1.2,
      },
      secretItems: [],
      topFindings: [{ ruleId: "AR-01", severity: "medium", category: "architecture", title: "High fan-out", path: "src/app/page.tsx", lineStart: 12 }],
    };

    const pdf = await generateWorkerRepoReportPdf(payload);
    assert.ok(Buffer.isBuffer(pdf));
    assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-");
    assert.ok(pdf.length > 1500, `Expected PDF > 1500 bytes, got ${pdf.length}`);
  });
});
