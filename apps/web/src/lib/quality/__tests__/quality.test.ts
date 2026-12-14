import type { RepoMetricsSummary } from "@gituni/contracts";
import { evaluateQualityScorecard } from "../evaluate";
import { POST } from "@/app/api/analyses/[id]/quality-score/route";
import { readGuestDiagram, signGuestScore } from "@/lib/public-analysis/guest-token";
import { redactSensitiveText } from "../../errors/redaction";
import { assertExportSafe, ExportSecurityError } from "../../diagrams/exporters";

jest.mock("server-only", () => ({}));
jest.mock("@/lib/auth/session", () => ({}));
jest.mock("@/lib/quality/service", () => ({}));
jest.mock("@/lib/quality/groq-summary", () => ({
  generateGroqQualitySummary: async ({ regenerate }: { regenerate: boolean }) => ({
    summary: regenerate ? "regenerated" : "initial", model: "test",
  }),
}));

test("guest scorecard opens and regenerates with no local analysis", async () => {
  const previous = process.env.GITHUB_TOKEN_ENC_KEY;
  process.env.GITHUB_TOKEN_ENC_KEY = "guest-score-test";
  try {
    const id = "pub_score_test";
    const scorecard = evaluateQualityScorecard({
      repoMetrics: makeHealthyMetrics(), repoVector: {}, analyzedFileCount: 60, tooSmall: false,
    });
    const data = { analysisSnapshotId: id, repositoryName: "test/repo", commitSha: "a".repeat(40), branch: "main", scorecard };
    const token = signGuestScore(data, Date.now() + 60000);
    const request = (scoreToken?: string, regenerate = false, snapshotId = id) => POST(
      new Request("https://example.org/quality-score", { method: "POST", body: JSON.stringify({ scoreToken, regenerate }) }),
      { params: Promise.resolve({ id: snapshotId }) },
    );
    const expectedCard = JSON.parse(JSON.stringify(scorecard));
    expect((await request()).status).toBe(404);
    expect(await (await request(token)).json()).toMatchObject({ snapshotId: id, scorecard: expectedCard, aiSummary: "initial" });
    expect(await (await request(token, true)).json()).toMatchObject({ scorecard: expectedCard, aiSummary: "regenerated" });
    expect((await request(token + "x")).status).toBe(404);
    expect((await request(token, false, "pub_other")).status).toBe(404);
    expect((await request(signGuestScore(data, Date.now() - 1))).status).toBe(404);
    expect(readGuestDiagram(id, token)).toBeNull();
  } finally {
    if (previous === undefined) delete process.env.GITHUB_TOKEN_ENC_KEY;
    else process.env.GITHUB_TOKEN_ENC_KEY = previous;
  }
});

function makeHealthyMetrics(overrides: Partial<RepoMetricsSummary> = {}): RepoMetricsSummary {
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

describe("Weighted Static-Analysis Quality Scorecard (1-100)", () => {
  it("scores 100/100 (Good) when all 10 parameters are 100% within healthy ranges", () => {
    const card = evaluateQualityScorecard({
      repoMetrics: makeHealthyMetrics(),
      repoVector: {
        weighted_violation_ratio: 0,
        files_in_cycles_ratio: 0,
        modularity_q_folder: 0.52,
        modularity_q_community: 0.58,
        files_over_300_loc_ratio: 0.02,
        god_module_count: 0,
        any_per_kloc: 0.4,
      },
      analyzedFileCount: 60,
      tooSmall: false,
    });

    expect(card.overallScore).toBe(100);
    expect(card.grade).toBe("good");
    expect(card.gradeLabel).toBe("Good");
    expect(card.parameters).toHaveLength(10);
    expect(card.parameters.every((p) => p.subScore === 100)).toBe(true);
    const weightSum = card.parameters.reduce((s, p) => s + p.weightPercent, 0);
    expect(Math.round(weightSum)).toBe(100);
  });

  it("classifies moderately degraded repositories as Average (50-74)", () => {
    const card = evaluateQualityScorecard({
      repoMetrics: makeHealthyMetrics({
        avgCc: 9.5,
        avgCognitive: 11.0,
        avgMi: 48,
        duplicationRatio: 0.075,
        techDebtRatioEst: 12.5,
        techDebtRating: "C",
        cycleCount: 3,
      }),
      repoVector: {
        weighted_violation_ratio: 0.045,
        files_in_cycles_ratio: 0.06,
        modularity_q_folder: 0.22,
        files_over_300_loc_ratio: 0.14,
        god_module_count: 1,
        any_per_kloc: 9,
      },
      analyzedFileCount: 50,
    });

    expect(card.overallScore).toBeGreaterThanOrEqual(50);
    expect(card.overallScore).toBeLessThanOrEqual(74);
    expect(card.grade).toBe("average");
    expect(card.gradeLabel).toBe("Average");
  });

  it("classifies severely degraded repositories as Bad (1-49) and enforces minimum floor of 1", () => {
    const card = evaluateQualityScorecard({
      repoMetrics: makeHealthyMetrics({
        avgCc: 25,
        avgCognitive: 30,
        avgMi: 10,
        duplicationRatio: 0.3,
        techDebtRatioEst: 45,
        techDebtRating: "E",
        tsStrict: false,
        cycleCount: 20,
      }),
      repoVector: {
        weighted_violation_ratio: 0.25,
        files_in_cycles_ratio: 0.4,
        modularity_q_folder: 0.0,
        modularity_q_community: 0.0,
        files_over_300_loc_ratio: 0.5,
        god_module_count: 5,
        any_per_kloc: 40,
      },
      analyzedFileCount: 40,
    });

    expect(card.overallScore).toBe(1);
    expect(card.grade).toBe("bad");
    expect(card.gradeLabel).toBe("Bad");
  });

  it("redistributes Modularity Q weight fairly on small repositories (<15 files)", () => {
    const card = evaluateQualityScorecard({
      repoMetrics: makeHealthyMetrics(),
      repoVector: {
        weighted_violation_ratio: 0,
        files_in_cycles_ratio: 0,
        modularity_q_folder: 0.05,
        files_over_300_loc_ratio: 0,
        god_module_count: 0,
        any_per_kloc: 0,
      },
      analyzedFileCount: 8,
      tooSmall: true,
    });

    const modRow = card.parameters.find((p) => p.key === "structural_modularity");
    expect(modRow?.exempt).toBe(true);
    expect(modRow?.weightPercent).toBe(0);
    expect(card.overallScore).toBe(100);
    expect(card.grade).toBe("good");
  });

  it("caps architectural violation percentage strictly within 0-100% even when severity-weighted ratio exceeds 1.0", () => {
    const card = evaluateQualityScorecard({
      repoMetrics: makeHealthyMetrics(),
      repoVector: {
        weighted_violation_ratio: 1.45,
        violation_total: 12,
        dependency_edge_count: 60,
        files_in_cycles_ratio: 0,
        modularity_q_folder: 0.4,
      },
      analyzedFileCount: 30,
    });
    const viol = card.parameters.find((p) => p.key === "layer_violations");
    expect(viol?.rawValue).toBe(20);
    expect(viol?.rawValue).toBeLessThanOrEqual(100);
    expect(viol?.measuredDisplay).toBe("20% (12 violations)");
  });

  it("redacts and blocks Groq gsk_ API keys from logs and exports", () => {
    const fakeKey = `gsk_${"A1b2C3d4E5f6G7h8I9j0K1l2"}`;
    expect(redactSensitiveText(`Key is ${fakeKey}`)).not.toContain("gsk_");
    expect(() => assertExportSafe(fakeKey)).toThrow(ExportSecurityError);
  });
});
