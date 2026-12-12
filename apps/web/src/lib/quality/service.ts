import "server-only";
import type {
  AnalysisSnapshotRecord,
  QualityBadgeSummary,
  QualityGrade,
  QualityScorecard,
  SnapshotQualityScoreRecord,
} from "@gituni/contracts";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { evaluateQualityScorecard, QUALITY_EVALUATOR_VERSION } from "@/lib/quality/evaluate";
import { generateGroqQualitySummary } from "./groq-summary";

export interface ResolvedQualityScoreResult {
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
  readonly fromCache: boolean;
  readonly summaryGeneratedAt: string | null;
}

function gradeToLabel(grade: QualityGrade): "Good" | "Average" | "Bad" {
  return grade === "good" ? "Good" : grade === "average" ? "Average" : "Bad";
}

async function resolveOwnedSnapshot(idOrJobId: string): Promise<{
  readonly snapshot: AnalysisSnapshotRecord;
  readonly repoFullName: string;
} | null> {
  const supabase = await createServerSupabaseClient();
  const { data: byId } = await supabase.from("analysis_snapshots").select("*").eq("id", idOrJobId).maybeSingle();
  let snap = byId as AnalysisSnapshotRecord | null;
  if (!snap) {
    const { data: byJob } = await supabase.from("analysis_snapshots").select("*").eq("job_id", idOrJobId).maybeSingle();
    snap = byJob as AnalysisSnapshotRecord | null;
  }
  if (!snap) return null;
  const { data: repo } = await supabase.from("repositories").select("full_name").eq("id", snap.repository_id).maybeSingle();
  return { snapshot: snap, repoFullName: repo?.full_name ? String(repo.full_name) : "Repository" };
}

async function computeAndUpsertScoreRow(snap: AnalysisSnapshotRecord): Promise<SnapshotQualityScoreRecord> {
  const admin = createServiceSupabaseClient();
  const { data: gRow } = await admin
    .from("graph_snapshots")
    .select("repo_vector")
    .eq("analysis_snapshot_id", snap.id)
    .maybeSingle();
  const scorecard = evaluateQualityScorecard({
    repoMetrics: snap.repo_metrics,
    repoVector: (gRow?.repo_vector as Record<string, number> | undefined) ?? null,
    analyzedFileCount: snap.analyzed_file_count,
    tooSmall: snap.too_small,
  });
  const { data: saved, error } = await admin
    .from("snapshot_quality_scores")
    .upsert(
      {
        snapshot_id: snap.id,
        overall_score: scorecard.overallScore,
        grade: scorecard.grade,
        evaluator_version: QUALITY_EVALUATOR_VERSION,
        scorecard,
        ai_summary: null,
        ai_model: null,
        summary_generated_at: null,
      },
      { onConflict: "snapshot_id" },
    )
    .select("*")
    .single();
  if (error || !saved) throw new Error("Failed to persist repository quality score.");
  return saved as SnapshotQualityScoreRecord;
}

async function ensureScoreRow(snap: AnalysisSnapshotRecord): Promise<SnapshotQualityScoreRecord> {
  const admin = createServiceSupabaseClient();
  const { data: existing } = await admin
    .from("snapshot_quality_scores")
    .select("*")
    .eq("snapshot_id", snap.id)
    .maybeSingle();
  if (existing && existing.evaluator_version === QUALITY_EVALUATOR_VERSION) {
    return existing as SnapshotQualityScoreRecord;
  }
  return computeAndUpsertScoreRow(snap);
}

export async function getOrCreateQualityBadgeForSnapshot(snap: AnalysisSnapshotRecord): Promise<QualityBadgeSummary> {
  const row = await ensureScoreRow(snap);
  return {
    snapshotId: snap.id,
    overallScore: row.overall_score,
    grade: row.grade,
    gradeLabel: gradeToLabel(row.grade),
  };
}

export async function getQualityBadgesByJobIds(
  jobIds: readonly string[],
): Promise<Readonly<Record<string, QualityBadgeSummary>>> {
  if (jobIds.length === 0) return {};
  const supabase = await createServerSupabaseClient();
  const { data: snaps } = await supabase
    .from("analysis_snapshots")
    .select("*")
    .in("job_id", [...jobIds]);
  const list = (snaps ?? []) as AnalysisSnapshotRecord[];
  if (list.length === 0) return {};

  const entries = await Promise.all(
    list.map(async (snap) => {
      const badge = await getOrCreateQualityBadgeForSnapshot(snap);
      return [snap.job_id, badge] as const;
    }),
  );
  return Object.fromEntries(entries);
}

async function findSavedSummaryForCommit(
  repositoryId: string,
  commitSha: string,
): Promise<{ readonly ai_summary: string; readonly ai_model: string | null; readonly summary_generated_at: string | null } | null> {
  const admin = createServiceSupabaseClient();
  const { data: siblings } = await admin
    .from("analysis_snapshots")
    .select("id")
    .eq("repository_id", repositoryId)
    .eq("commit_sha", commitSha)
    .limit(10);
  const ids = (siblings ?? []).map((s) => String(s.id));
  if (ids.length === 0) return null;
  const { data: saved } = await admin
    .from("snapshot_quality_scores")
    .select("ai_summary, ai_model, summary_generated_at")
    .in("snapshot_id", ids)
    .eq("evaluator_version", QUALITY_EVALUATOR_VERSION)
    .not("ai_summary", "is", null)
    .order("summary_generated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return saved?.ai_summary
    ? { ai_summary: String(saved.ai_summary), ai_model: saved.ai_model ? String(saved.ai_model) : null, summary_generated_at: saved.summary_generated_at ? String(saved.summary_generated_at) : null }
    : null;
}

export async function getOrCreateQualityScoreDetail(
  idOrJobId: string,
  opts?: { readonly forceRegenerate?: boolean },
): Promise<ResolvedQualityScoreResult | null> {
  const resolved = await resolveOwnedSnapshot(idOrJobId);
  if (!resolved) return null;
  const { snapshot, repoFullName } = resolved;
  const row = await ensureScoreRow(snapshot);
  const force = Boolean(opts?.forceRegenerate);

  let aiSummary = force ? null : row.ai_summary;
  let aiModel = row.ai_model ?? "openai/gpt-oss-120b";
  let summaryGeneratedAt = row.summary_generated_at;
  let fromCache = Boolean(aiSummary);

  if (!aiSummary && !force) {
    const reuse = await findSavedSummaryForCommit(snapshot.repository_id, snapshot.commit_sha);
    if (reuse) {
      aiSummary = reuse.ai_summary;
      aiModel = reuse.ai_model ?? aiModel;
      summaryGeneratedAt = reuse.summary_generated_at;
      fromCache = true;
      const admin = createServiceSupabaseClient();
      await admin.from("snapshot_quality_scores").update({ ai_summary: aiSummary, ai_model: aiModel, summary_generated_at: summaryGeneratedAt }).eq("snapshot_id", snapshot.id);
    }
  }

  if (!aiSummary) {
    const gen = await generateGroqQualitySummary({ repoFullName, commitSha: snapshot.commit_sha, scorecard: row.scorecard, regenerate: force });
    aiSummary = gen.summary;
    aiModel = gen.model;
    fromCache = false;
    if (gen.persisted) {
      summaryGeneratedAt = new Date().toISOString();
      const admin = createServiceSupabaseClient();
      await admin.from("snapshot_quality_scores").update({ ai_summary: gen.summary, ai_model: gen.model, summary_generated_at: summaryGeneratedAt }).eq("snapshot_id", snapshot.id);
    }
  }

  return {
    snapshotId: snapshot.id, repositoryName: repoFullName, commitSha: snapshot.commit_sha, branch: snapshot.branch,
    overallScore: row.overall_score, grade: row.grade, gradeLabel: gradeToLabel(row.grade), scorecard: row.scorecard,
    aiSummary, aiModel, fromCache, summaryGeneratedAt,
  };
}
