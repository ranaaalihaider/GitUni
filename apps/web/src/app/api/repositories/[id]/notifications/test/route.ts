import { NextResponse, type NextRequest } from "next/server";
import {
  evaluateNotificationTriggers,
  type QualityScorecard,
  type RepoMetricsSummary,
  type RepoNotificationSettings,
  type RepoReportEmailPayload,
} from "@gituni/contracts";
import { getVerifiedUser } from "@/lib/supabase/server";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { getDecryptedSmtpConfig } from "@/lib/notifications/smtp-store";
import { sendRepoAlertEmail } from "@/lib/notifications/email-renderer";
import { evaluateQualityScorecard } from "@/lib/quality/evaluate";

export const dynamic = "force-dynamic";

function buildEmptyTestReport(repoFullName: string, defaultBranch: string, settings: RepoNotificationSettings): RepoReportEmailPayload {
  const emptyMetrics: RepoMetricsSummary = {
    totalLoc: 0, totalSloc: 0, avgCc: 0, maxCc: 0, avgCognitive: 0, avgMi: 100,
    commentRatio: 0, duplicationRatio: 0, anyCount: 0, tsStrict: true, filesOver300Loc: 0,
    cycleCount: 0, longestDependencyChain: 0, techDebtRatioEst: 0, techDebtRating: "A",
    folderCohesionAvg: null, findingsBySeverity: { info: 0, low: 0, medium: 0, high: 0, critical: 0 },
  };
  const scorecard = evaluateQualityScorecard({ repoMetrics: emptyMetrics, analyzedFileCount: 0, tooSmall: true });
  return {
    repositoryFullName: repoFullName, branch: defaultBranch, commitSha: "0000000",
    commitMessage: "Test alert report (no commit analyzed yet)", analyzedAt: new Date().toISOString(),
    recipientName: settings.recipient_name, recipientRole: settings.recipient_role, recipientEmail: settings.recipient_email,
    triggeredRules: [{ key: "every_analysis", label: "Manual Test Report", detail: "Triggered manually from Repository Notification Settings", severity: "info" }],
    isTest: true, scorecard,
    summary: { totalFiles: 0, analyzedFiles: 0, totalLoc: 0, totalSloc: 0, secretCount: 0, layerViolationCount: 0, cycleCount: 0, totalFindings: 0, findingsBySeverity: {}, avgCc: 0, avgCognitive: 0, avgMi: 100, techDebtRatio: 0, duplicationRatio: 0 },
    secretItems: [], topFindings: [],
  };
}

interface FindingSnapRow {
  readonly rule_id: string;
  readonly category: string;
  readonly severity: string;
  readonly title: string;
  readonly path: string;
  readonly line_start: number | null;
  readonly evidence: Record<string, unknown> | null;
}

function isSecretFinding(f: { readonly category: string; readonly rule_id: string }): boolean {
  return f.category === "security_secret" || f.category === "security" || f.rule_id.startsWith("SEC-");
}

function readRedactedPreview(evidence: Record<string, unknown> | null): string | null {
  if (!evidence) return null;
  if (typeof evidence.redacted_preview === "string") return evidence.redacted_preview;
  if (typeof evidence.maskedPreview === "string") return evidence.maskedPreview;
  return null;
}

function buildSnapshotPayload(
  ctx: { readonly repoFullName: string; readonly settings: RepoNotificationSettings; readonly snap: Record<string, unknown> },
  extras: { readonly scorecard: QualityScorecard; readonly allFindings: readonly FindingSnapRow[]; readonly layerViolations: number },
): RepoReportEmailPayload {
  const metrics = ctx.snap.repo_metrics as RepoMetricsSummary;
  const secretFindings = extras.allFindings.filter(isSecretFinding);
  const critHigh = extras.allFindings.filter((f) => f.severity === "critical" || f.severity === "high").length;
  const matched = evaluateNotificationTriggers(ctx.settings, {
    overallScore: extras.scorecard.overallScore, grade: extras.scorecard.grade, secretCount: secretFindings.length,
    layerViolationCount: extras.layerViolations, circularDependencyCount: metrics.cycleCount, criticalOrHighFindingsCount: critHigh,
  });
  const triggeredRules = matched.length > 0 ? matched : [{ key: "every_analysis" as const, label: "Manual Test Report", detail: "Sent manually using the latest analyzed commit snapshot", severity: "info" as const }];

  return {
    repositoryFullName: ctx.repoFullName, branch: String(ctx.snap.branch), commitSha: String(ctx.snap.commit_sha),
    commitMessage: ctx.snap.commit_message_first_line ? String(ctx.snap.commit_message_first_line) : null,
    analyzedAt: String(ctx.snap.completed_at ?? new Date().toISOString()),
    recipientName: ctx.settings.recipient_name, recipientRole: ctx.settings.recipient_role, recipientEmail: ctx.settings.recipient_email,
    triggeredRules, isTest: true, scorecard: extras.scorecard,
    summary: {
      totalFiles: Number(ctx.snap.file_count ?? 0), analyzedFiles: Number(ctx.snap.analyzed_file_count ?? 0),
      totalLoc: metrics.totalLoc, totalSloc: metrics.totalSloc, secretCount: secretFindings.length,
      layerViolationCount: extras.layerViolations, cycleCount: metrics.cycleCount, totalFindings: extras.allFindings.length,
      findingsBySeverity: metrics.findingsBySeverity, avgCc: metrics.avgCc, avgCognitive: metrics.avgCognitive,
      avgMi: metrics.avgMi, techDebtRatio: metrics.techDebtRatioEst * 100, duplicationRatio: metrics.duplicationRatio * 100,
    },
    secretItems: secretFindings.slice(0, 12).map((s) => ({
      ruleId: s.rule_id, title: s.title, severity: s.severity, path: s.path, lineStart: s.line_start,
      maskedPreview: readRedactedPreview(s.evidence),
    })),
    topFindings: extras.allFindings.filter((f) => !isSecretFinding(f)).slice(0, 12).map((f) => ({
      ruleId: f.rule_id, severity: f.severity, category: f.category, title: f.title, path: f.path, lineStart: f.line_start,
    })),
  };
}

async function loadLatestSnapshotReportData(
  supabase: Awaited<ReturnType<typeof getVerifiedUser>>["supabase"],
  repo: { readonly id: string; readonly fullName: string; readonly defaultBranch: string },
  settings: RepoNotificationSettings,
): Promise<{ readonly payload: RepoReportEmailPayload; readonly snapshotId: string | null }> {
  const { data: snap } = await supabase
    .from("analysis_snapshots")
    .select("id, branch, commit_sha, commit_message_first_line, completed_at, file_count, analyzed_file_count, repo_metrics")
    .eq("repository_id", repo.id)
    .order("completed_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!snap) return { snapshotId: null, payload: buildEmptyTestReport(repo.fullName, repo.defaultBranch, settings) };

  const [{ data: scoreRow }, { data: findingsRows }, { data: graphRow }] = await Promise.all([
    supabase.from("snapshot_quality_scores").select("scorecard").eq("snapshot_id", snap.id).maybeSingle(),
    supabase.from("findings").select("rule_id, category, severity, title, path, line_start, evidence").eq("snapshot_id", snap.id).limit(500),
    supabase.from("dependency_graphs").select("repo_vector").eq("analysis_snapshot_id", snap.id).maybeSingle(),
  ]);

  const metrics = snap.repo_metrics as RepoMetricsSummary;
  const repoVector = (graphRow?.repo_vector as Record<string, number> | null) ?? null;
  const scorecard = (scoreRow?.scorecard as QualityScorecard | undefined) ?? evaluateQualityScorecard({ repoMetrics: metrics, repoVector, analyzedFileCount: Number(snap.analyzed_file_count ?? 0) });
  return {
    snapshotId: String(snap.id),
    payload: buildSnapshotPayload(
      { repoFullName: repo.fullName, settings, snap },
      { scorecard, allFindings: (findingsRows ?? []) as FindingSnapRow[], layerViolations: Math.round(repoVector?.violation_total ?? 0) },
    ),
  };
}

export async function POST(
  _request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });

  const { id } = await context.params;
  const { data: repo } = await supabase.from("repositories").select("id, full_name, default_branch").eq("id", id).maybeSingle();
  if (!repo) return NextResponse.json({ code: "NOT_FOUND", message: "Repository not found." }, { status: 404 });

  const { data: settingsRow } = await supabase.from("repo_notification_settings").select("*").eq("repository_id", id).maybeSingle();
  const settings = settingsRow as RepoNotificationSettings | null;
  if (!settings || !settings.recipient_email || !settings.recipient_name) {
    return NextResponse.json({ code: "SETTINGS_INCOMPLETE", message: "Save the recipient's name, role, and email before sending a test report." }, { status: 400 });
  }

  const smtp = await getDecryptedSmtpConfig();
  if (!smtp || !smtp.enabled) {
    return NextResponse.json({ code: "SMTP_NOT_CONFIGURED", message: "Outgoing Gmail SMTP is not enabled yet. Ask your System Administrator to configure it in Admin → Email / SMTP." }, { status: 400 });
  }

  const { payload, snapshotId } = await loadLatestSnapshotReportData(
    supabase,
    { id, fullName: String(repo.full_name), defaultBranch: String(repo.default_branch) },
    settings,
  );
  const svc = createServiceSupabaseClient();
  const triggerLabels = payload.triggeredRules.map((r) => r.label);

  try {
    await sendRepoAlertEmail(smtp, payload);
    await svc.from("repo_notification_logs").insert({
      repository_id: id, snapshot_id: snapshotId, user_id: user.id,
      commit_sha: payload.commitSha, branch: payload.branch,
      recipient_name: settings.recipient_name, recipient_role: settings.recipient_role, recipient_email: settings.recipient_email,
      triggered_rules: triggerLabels, is_test: true, status: "sent", error_message: null,
    });
    return NextResponse.json({ ok: true, message: `Test email & PDF report sent to ${settings.recipient_role} ${settings.recipient_name} (${settings.recipient_email}).` });
  } catch (err) {
    const safeErr = (err instanceof Error ? err.message : String(err)).replace(/pass[^\s]*/gi, "[REDACTED]").slice(0, 220);
    await svc.from("repo_notification_logs").insert({
      repository_id: id, snapshot_id: snapshotId, user_id: user.id,
      commit_sha: payload.commitSha, branch: payload.branch,
      recipient_name: settings.recipient_name, recipient_role: settings.recipient_role, recipient_email: settings.recipient_email,
      triggered_rules: triggerLabels, is_test: true, status: "failed", error_message: safeErr,
    });
    return NextResponse.json({ code: "EMAIL_SEND_FAILED", message: `Failed to send test report: ${safeErr}` }, { status: 400 });
  }
}
