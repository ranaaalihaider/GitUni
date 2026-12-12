import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getOrCreateQualityScoreDetail } from "@/features/quality/service";
import { generateGroqQualitySummary } from "@/features/quality/groq-summary";
import { getPublicAnalysis, isPublicSnapshotId } from "@/lib/public-analysis/store";

async function handlePublicQualityScore(id: string, forceRegenerate: boolean) {
  const pub = getPublicAnalysis(id);
  if (!pub) return NextResponse.json({ code: "NOT_FOUND", message: "Temporary public analysis expired. Re-run analysis." }, { status: 404 });
  if (!forceRegenerate && pub.aiSummary) {
    return NextResponse.json({
      snapshotId: pub.id, repositoryName: pub.meta.fullName, commitSha: pub.meta.commitSha, branch: pub.meta.defaultBranch,
      overallScore: pub.scorecard.overallScore, grade: pub.scorecard.grade, gradeLabel: pub.scorecard.gradeLabel,
      scorecard: pub.scorecard, aiSummary: pub.aiSummary.aiSummary, aiModel: pub.aiSummary.aiModel,
      fromCache: true, summaryGeneratedAt: pub.aiSummary.generatedAt,
    });
  }
  const ai = await generateGroqQualitySummary({ repoFullName: pub.meta.fullName, commitSha: pub.meta.commitSha, scorecard: pub.scorecard, regenerate: forceRegenerate });
  const generatedAt = new Date().toISOString();
  pub.aiSummary = { aiSummary: ai.summary, aiModel: ai.model, generatedAt };
  return NextResponse.json({
    snapshotId: pub.id, repositoryName: pub.meta.fullName, commitSha: pub.meta.commitSha, branch: pub.meta.defaultBranch,
    overallScore: pub.scorecard.overallScore, grade: pub.scorecard.grade, gradeLabel: pub.scorecard.gradeLabel,
    scorecard: pub.scorecard, aiSummary: ai.summary, aiModel: ai.model,
    fromCache: false, summaryGeneratedAt: generatedAt,
  });
}

async function handleQualityScore(id: string, forceRegenerate: boolean) {
  if (isPublicSnapshotId(id)) return handlePublicQualityScore(id, forceRegenerate);
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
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
  return handleQualityScore(id, true);
}
