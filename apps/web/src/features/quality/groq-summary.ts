import "server-only";
import type { QualityScorecard } from "@gituni/contracts";

const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";

export function buildDeterministicQualitySummary(repoFullName: string, scorecard: QualityScorecard): string {
  const optimal = scorecard.parameters.filter((p) => p.status === "optimal").map((p) => p.name);
  const weak = [...scorecard.parameters]
    .filter((p) => !p.exempt && p.subScore < 85)
    .sort((a, b) => (b.weightPercent * (100 - b.subScore)) - (a.weightPercent * (100 - a.subScore)))
    .slice(0, 3);

  const intro = `${repoFullName} achieved an overall static-analysis quality score of ${scorecard.overallScore}/100 (${scorecard.gradeLabel}).`;
  const strengths = optimal.length > 0
    ? `Key strengths within healthy benchmark ranges: ${optimal.slice(0, 4).join(", ")}.`
    : "Several foundational metrics show room for architectural refinement.";
  const actions = weak.length > 0
    ? `Highest-impact improvements to raise the score: ${weak.map((w) => `${w.name} (${w.measuredDisplay} vs target ${w.normalRange}, ${w.weightPercent}% weight)`).join("; ")}.`
    : "All weighted parameters are operating near optimal industry benchmarks.";
  return `${intro}\n\n${strengths}\n\n${actions}`;
}

function buildGroqPrompt(repoFullName: string, commitSha: string, scorecard: QualityScorecard): string {
  const lines = scorecard.parameters.map(
    (p) => `- ${p.name} [${p.weightPercent}% weight]: measured ${p.measuredDisplay} | healthy range: ${p.normalRange} (${p.source}) | sub-score: ${p.subScore}/100 (${p.weightedPoints}/${p.weightPercent} pts)`,
  );
  return [
    `You are a Principal Software Architect reviewing deterministic static analysis results for GitHub repository "${repoFullName}" (commit ${commitSha.slice(0, 7)}).`,
    `Overall Score: ${scorecard.overallScore}/100 — Verdict: ${scorecard.gradeLabel} (Good: 75-100, Average: 50-74, Bad: 1-49).`,
    "Weighted Parameters:",
    ...lines,
    "",
    "Write a concise, authoritative 3-short-paragraph executive summary (110-150 words total, plain text without markdown tables or headings):",
    "1) Why the repository earned this score and verdict.",
    "2) Its strongest architectural/code-quality metrics.",
    "3) The top 2-3 highest-weight improvements that will raise the score the most, citing exact numbers from above.",
  ].join("\n");
}

async function fetchGroqCompletion(apiKey: string, model: string, prompt: string, temperature: number): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14_000);
  try {
    const res = await fetch(GROQ_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        temperature,
        max_completion_tokens: 2048,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      readonly choices?: ReadonlyArray<{ readonly message?: { readonly content?: string | null } }>;
    };
    return body.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function generateGroqQualitySummary(params: {
  readonly repoFullName: string;
  readonly commitSha: string;
  readonly scorecard: QualityScorecard;
  readonly regenerate?: boolean;
}): Promise<{ readonly summary: string; readonly model: string; readonly persisted: boolean }> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  const model = process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
  if (apiKey) {
    const prompt = buildGroqPrompt(params.repoFullName, params.commitSha, params.scorecard);
    const text = await fetchGroqCompletion(apiKey, model, prompt, params.regenerate ? 0.55 : 0.2);
    if (text) return { summary: text, model, persisted: true };
  }
  return {
    summary: buildDeterministicQualitySummary(params.repoFullName, params.scorecard),
    model: "deterministic-fallback",
    persisted: false,
  };
}
