import { evaluateQualityScorecard } from "@/lib/quality/evaluate";
import { makeHealthyMetrics } from "@/lib/quality/__tests__/metrics";
import { POST } from "@/app/api/analyses/[id]/quality-score/route";
import { readGuestDiagram, signGuestScore } from "@/lib/public-analysis/guest-token";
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
