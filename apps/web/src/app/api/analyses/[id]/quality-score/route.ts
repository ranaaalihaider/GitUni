import { NextResponse } from "next/server";
import { getCurrentAuthUserId } from "@/lib/auth/session";
import { getOrCreateQualityScoreDetail } from "@/lib/quality/service";
import { generateGroqQualitySummary } from "@/lib/quality/groq-summary";
import { readGuestScore } from "@/lib/public-analysis/guest-token";
import { guestScoreData, getPublicAnalysis, isPublicSnapshotId } from "@/lib/public-analysis/store";

async function handlePublicQualityScore(id: string, forceRegenerate: boolean, token?: unknown) {
  const pub = getPublicAnalysis(id);
  const data = pub ? guestScoreData(pub) : readGuestScore(id, token);
  if (!data) return NextResponse.json({ code: "NOT_FOUND", message: "Temporary public analysis expired. Re-run analysis." }, { status: 404 });

  const { repositoryName, commitSha, branch, scorecard } = data;
  let summary = forceRegenerate ? undefined : pub?.aiSummary;
  const fromCache = Boolean(summary);
  if (!summary) {
    const ai = await generateGroqQualitySummary({ repoFullName: repositoryName, commitSha, scorecard, regenerate: forceRegenerate });
    summary = { aiSummary: ai.summary, aiModel: ai.model, generatedAt: new Date().toISOString() };
    if (pub) pub.aiSummary = summary;
  }
  return NextResponse.json({
    snapshotId: id, repositoryName, commitSha, branch, scorecard,
    overallScore: scorecard.overallScore, grade: scorecard.grade, gradeLabel: scorecard.gradeLabel,
    aiSummary: summary.aiSummary, aiModel: summary.aiModel, summaryGeneratedAt: summary.generatedAt, fromCache,
  });
}

async function handleQualityScore(id: string, forceRegenerate: boolean) {
  if (isPublicSnapshotId(id)) return handlePublicQualityScore(id, forceRegenerate);
  const userId = await getCurrentAuthUserId();
  if (!userId) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Sign in required." }, { status: 401 });
  }
  try {
    const detail = await getOrCreateQualityScoreDetail(id, { forceRegenerate });
    if (!detail) {
      return NextResponse.json({ code: "NOT_FOUND", message: "Quality scorecard not found for this snapshot." }, { status: 404 });
    }
    return NextResponse.json(detail);
  } catch {
    return NextResponse.json({ code: "QUALITY_ERROR", message: "Could not load repository quality scorecard." }, { status: 500 });
  }
}

export async function GET(
  _request: Request,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  return handleQualityScore(id, false);
}

export async function POST(
  _request: Request,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  if (isPublicSnapshotId(id)) {
    const body = await _request.json().catch(() => null);
    return handlePublicQualityScore(id, body?.regenerate !== false, body?.scoreToken);
  }
  return handleQualityScore(id, true);
}
