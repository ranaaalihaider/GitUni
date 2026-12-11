import crypto from "node:crypto";
import type pg from "pg";
import nodemailer from "nodemailer";
import type {
  QualityScorecard,
  RepoNotificationSettings,
  RepoReportEmailPayload,
  TriggeredRuleMatch,
} from "@gituni/contracts";
import type { StaticAnalysisOutput } from "../analysis/run-static-analysis.ts";
import { generateWorkerRepoReportPdf } from "./report-pdf.ts";
import { evaluateWorkerNotificationTriggers } from "./evaluate-triggers.ts";

interface SmtpRow {
  readonly enabled: boolean;
  readonly sender_name: string;
  readonly smtp_host: string;
  readonly smtp_port: number;
  readonly smtp_secure: boolean;
  readonly smtp_user: string;
  readonly smtp_pass_enc: Buffer | null;
  readonly smtp_pass_iv: Buffer | null;
  readonly smtp_pass_auth_tag: Buffer | null;
}

function decryptSmtpPassword(row: SmtpRow): string {
  const rawKey = process.env.GITHUB_TOKEN_ENC_KEY;
  if (!rawKey) throw new Error("Missing GITHUB_TOKEN_ENC_KEY");
  if (!row.smtp_pass_enc || !row.smtp_pass_iv || !row.smtp_pass_auth_tag) {
    throw new Error("SMTP password not configured");
  }
  const decipher = crypto.createDecipheriv("aes-256-gcm", Buffer.from(rawKey, "base64"), row.smtp_pass_iv);
  decipher.setAuthTag(row.smtp_pass_auth_tag);
  return Buffer.concat([decipher.update(row.smtp_pass_enc), decipher.final()]).toString("utf8");
}

function escapeHtml(raw: string): string {
  return raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function buildHtmlEmail(payload: RepoReportEmailPayload): string {
  const shortSha = payload.commitSha.slice(0, 7);
  const badge =
    payload.scorecard.grade === "good"
      ? { bg: "#DCFCE7", color: "#065F46", border: "#059669" }
      : payload.scorecard.grade === "average"
        ? { bg: "#FEF0D1", color: "#8A4B00", border: "#E59A00" }
        : { bg: "#FFE4E6", color: "#9F1239", border: "#E11D48" };
  const triggersHtml = payload.triggeredRules
    .map((r) => {
      const style =
        r.severity === "alert"
          ? "background:#FFE4E6;color:#9F1239;border:1px solid #FECDD3;"
          : r.severity === "positive"
            ? "background:#DCFCE7;color:#065F46;border:1px solid #A7F3D0;"
            : "background:#EFF6FF;color:#1E3A8A;border:1px solid #BFDBFE;";
      return `<li style="margin:6px 0;padding:8px 12px;border-radius:6px;${style}font-size:13px;"><strong>${escapeHtml(r.label)}:</strong> ${escapeHtml(r.detail)}</li>`;
    })
    .join("");

  return `<!DOCTYPE html><html lang="en"><body style="margin:0;padding:24px;background:#F1ECE3;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#14213D;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:660px;margin:0 auto;background:#FAF7F2;border:1px solid #CFC5B4;border-radius:12px;overflow:hidden;">
<tr><td style="background:#14213D;padding:22px 26px;color:#FFFFFF;">
  <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#FFD166;font-weight:700;">GitUni Repository Intelligence</div>
  <h1 style="margin:6px 0 0;font-size:20px;color:#FFFFFF;">${escapeHtml(payload.repositoryFullName)}</h1>
  <div style="margin-top:6px;font-size:13px;color:#D6E0F0;font-family:monospace;">${escapeHtml(payload.branch)} @ ${escapeHtml(shortSha)}${payload.commitMessage ? ` — “${escapeHtml(payload.commitMessage.slice(0, 90))}”` : ""}</div>
</td></tr>
<tr><td style="padding:24px 26px;">
  <p style="margin:0 0 12px;font-size:15px;line-height:1.6;">Dear <strong>${escapeHtml(payload.recipientRole)} ${escapeHtml(payload.recipientName)}</strong>,</p>
  <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">A new commit analysis has completed for <strong>${escapeHtml(payload.repositoryFullName)}</strong> and matched <strong>${payload.triggeredRules.length}</strong> configured alert checkpoint${payload.triggeredRules.length === 1 ? "" : "s"}.</p>
  <div style="margin:0 0 18px;padding:14px 16px;background:#FFFFFF;border:1px solid #CFC5B4;border-radius:8px;">
    <div style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#64748B;font-weight:700;margin-bottom:8px;">Triggered Checkpoints</div>
    <ul style="list-style:none;margin:0;padding:0;">${triggersHtml}</ul>
  </div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px;border-collapse:separate;border-spacing:8px;"><tr>
    <td style="width:25%;padding:12px;background:#FFFFFF;border:1px solid #CFC5B4;border-radius:8px;text-align:center;"><div style="font-size:11px;color:#64748B;text-transform:uppercase;">Score</div><div style="font-size:20px;font-weight:700;color:${badge.color};margin-top:4px;">${payload.scorecard.overallScore}/100</div><div style="display:inline-block;margin-top:4px;padding:2px 8px;border-radius:99px;font-size:11px;font-weight:700;background:${badge.bg};color:${badge.color};border:1px solid ${badge.border};">${escapeHtml(payload.scorecard.gradeLabel)}</div></td>
    <td style="width:25%;padding:12px;background:#FFFFFF;border:1px solid #CFC5B4;border-radius:8px;text-align:center;"><div style="font-size:11px;color:#64748B;text-transform:uppercase;">Secrets</div><div style="font-size:20px;font-weight:700;color:${payload.summary.secretCount > 0 ? "#9F1239" : "#065F46"};margin-top:4px;">${payload.summary.secretCount}</div><div style="font-size:11px;color:#64748B;margin-top:4px;">${payload.summary.secretCount > 0 ? "Exposed" : "Clean"}</div></td>
    <td style="width:25%;padding:12px;background:#FFFFFF;border:1px solid #CFC5B4;border-radius:8px;text-align:center;"><div style="font-size:11px;color:#64748B;text-transform:uppercase;">Architecture</div><div style="font-size:20px;font-weight:700;color:#14213D;margin-top:4px;">${payload.summary.layerViolationCount}</div><div style="font-size:11px;color:#64748B;margin-top:4px;">${payload.summary.cycleCount} cycle(s)</div></td>
    <td style="width:25%;padding:12px;background:#FFFFFF;border:1px solid #CFC5B4;border-radius:8px;text-align:center;"><div style="font-size:11px;color:#64748B;text-transform:uppercase;">Codebase</div><div style="font-size:20px;font-weight:700;color:#14213D;margin-top:4px;">${payload.summary.analyzedFiles}</div><div style="font-size:11px;color:#64748B;margin-top:4px;">${payload.summary.totalLoc.toLocaleString()} LOC</div></td>
  </tr></table>
  <p style="margin:0;font-size:13px;line-height:1.6;color:#334155;">A complete, formatted <strong>PDF Executive Repository Analysis Report</strong> is attached with full metrics, weighted scorecard, security findings, and architectural breakdown.</p>
</td></tr>
<tr><td style="padding:14px 26px;background:#EFE9DE;border-top:1px solid #CFC5B4;font-size:11px;color:#64748B;">Sent automatically by GitUni · Automated Static Analysis &amp; Architecture Governance</td></tr>
</table></body></html>`;
}

function extractSummaryMetrics(analysis: StaticAnalysisOutput, secretCount: number) {
  const sevCounts: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of analysis.findings) sevCounts[f.severity] = (sevCounts[f.severity] ?? 0) + 1;
  return {
    totalFiles: analysis.fileMetrics.length,
    analyzedFiles: analysis.fileMetrics.filter((f) => f.parse_status !== "skipped").length,
    totalLoc: analysis.repoMetrics.totalLoc, totalSloc: analysis.repoMetrics.totalSloc, secretCount,
    layerViolationCount: Math.round(analysis.dependencyGraph.repoVector.violation_total ?? 0),
    cycleCount: analysis.repoMetrics.cycleCount, totalFindings: analysis.findings.length,
    findingsBySeverity: sevCounts, avgCc: analysis.repoMetrics.avgCc, avgCognitive: analysis.repoMetrics.avgCognitive,
    avgMi: analysis.repoMetrics.avgMi, techDebtRatio: analysis.repoMetrics.techDebtRatioEst * 100, duplicationRatio: analysis.repoMetrics.duplicationRatio * 100,
  };
}

function isSecretFinding(f: { readonly category: string; readonly rule_id: string }): boolean {
  return f.category === "security_secret" || f.category === "security" || f.rule_id.startsWith("SEC-");
}

function readRedactedPreview(evidence: Record<string, unknown> | null | undefined): string | null {
  if (!evidence) return null;
  if (typeof evidence.redacted_preview === "string") return evidence.redacted_preview;
  if (typeof evidence.maskedPreview === "string") return evidence.maskedPreview;
  return null;
}

function buildPayload(
  settings: RepoNotificationSettings,
  ctx: { readonly repositoryFullName: string; readonly branch: string; readonly commitSha: string; readonly commitMessage: string | null; readonly scorecard: QualityScorecard },
  analysis: StaticAnalysisOutput,
  triggeredRules: readonly TriggeredRuleMatch[],
): RepoReportEmailPayload {
  const secretFindings = analysis.findings.filter(isSecretFinding);
  return {
    repositoryFullName: ctx.repositoryFullName, branch: ctx.branch, commitSha: ctx.commitSha,
    commitMessage: ctx.commitMessage, analyzedAt: new Date().toISOString(),
    recipientName: settings.recipient_name, recipientRole: settings.recipient_role, recipientEmail: settings.recipient_email,
    triggeredRules, isTest: false, scorecard: ctx.scorecard,
    summary: extractSummaryMetrics(analysis, secretFindings.length),
    secretItems: secretFindings.slice(0, 12).map((s) => ({
      ruleId: s.rule_id, title: s.title, severity: s.severity, path: s.path ?? "(repository)", lineStart: s.line_start,
      maskedPreview: readRedactedPreview(s.evidence),
    })),
    topFindings: analysis.findings.filter((f) => !isSecretFinding(f)).slice(0, 12).map((f) => ({
      ruleId: f.rule_id, severity: f.severity, category: f.category, title: f.title, path: f.path ?? "(repository)", lineStart: f.line_start,
    })),
  };
}

async function recordDeliveryLog(
  pool: pg.Pool,
  row: {
    readonly repositoryId: string;
    readonly snapshotId: string;
    readonly userId: string;
    readonly commitSha: string;
    readonly branch: string;
    readonly settings: RepoNotificationSettings;
    readonly triggerLabels: readonly string[];
    readonly status: "sent" | "failed";
    readonly errorMessage: string | null;
  },
): Promise<void> {
  await pool.query(
    `INSERT INTO public.repo_notification_logs (repository_id, snapshot_id, user_id, commit_sha, branch, recipient_name, recipient_role, recipient_email, triggered_rules, is_test, status, error_message)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,false,$10,$11) ON CONFLICT DO NOTHING`,
    [row.repositoryId, row.snapshotId, row.userId, row.commitSha, row.branch, row.settings.recipient_name, row.settings.recipient_role, row.settings.recipient_email, row.triggerLabels, row.status, row.errorMessage],
  );
}

async function deliverEmailAndLog(
  pool: pg.Pool,
  smtp: SmtpRow,
  payload: RepoReportEmailPayload,
  meta: { readonly settings: RepoNotificationSettings; readonly repositoryId: string; readonly snapshotId: string; readonly userId: string },
): Promise<void> {
  const { settings } = meta;
  const triggerLabels = payload.triggeredRules.map((t) => t.label);
  try {
    const password = decryptSmtpPassword(smtp);
    const pdfBuffer = await generateWorkerRepoReportPdf(payload);
    const transporter = nodemailer.createTransport({ host: smtp.smtp_host, port: smtp.smtp_port, secure: smtp.smtp_secure, auth: { user: smtp.smtp_user, pass: password } });
    const safeSlug = payload.repositoryFullName.replace(/[^a-zA-Z0-9._-]+/g, "-");
    await transporter.sendMail({
      from: `"${smtp.sender_name.replace(/"/g, "")}" <${smtp.smtp_user}>`,
      to: settings.recipient_email,
      subject: `[GitUni] ${payload.repositoryFullName} @ ${payload.commitSha.slice(0, 7)} — ${payload.scorecard.gradeLabel} (${payload.scorecard.overallScore}/100)`,
      text: `Dear ${settings.recipient_role} ${settings.recipient_name},\n\nRepository ${payload.repositoryFullName} (${payload.branch}@${payload.commitSha.slice(0, 7)}) matched: ${triggerLabels.join(", ")}.\nQuality Score: ${payload.scorecard.overallScore}/100 (${payload.scorecard.gradeLabel}) | Secrets Exposed: ${payload.summary.secretCount}.\nSee attached PDF report.`,
      html: buildHtmlEmail(payload),
      attachments: [{ filename: `${safeSlug}-${payload.commitSha.slice(0, 7)}-report.pdf`, content: pdfBuffer, contentType: "application/pdf" }],
    });
    await recordDeliveryLog(pool, { ...meta, commitSha: payload.commitSha, branch: payload.branch, triggerLabels, status: "sent", errorMessage: null });
    console.log(`[gituni-worker] dispatched alert email for ${payload.repositoryFullName}@${payload.commitSha.slice(0, 7)} (${triggerLabels.length} rule(s))`);
  } catch (err) {
    const safeErr = (err instanceof Error ? err.message : String(err)).replace(/pass[^\s]*/gi, "[REDACTED]").slice(0, 220);
    await recordDeliveryLog(pool, { ...meta, commitSha: payload.commitSha, branch: payload.branch, triggerLabels, status: "failed", errorMessage: safeErr });
  }
}

async function loadDispatchInputs(pool: pg.Pool, repositoryId: string, snapshotId: string) {
  const [{ rows: settingRows }, { rows: scoreRows }, { rows: already }] = await Promise.all([
    pool.query<RepoNotificationSettings>(`SELECT * FROM public.repo_notification_settings WHERE repository_id = $1 AND enabled = true LIMIT 1`, [repositoryId]),
    pool.query<{ readonly scorecard: QualityScorecard }>(`SELECT scorecard FROM public.snapshot_quality_scores WHERE snapshot_id = $1 LIMIT 1`, [snapshotId]),
    pool.query(`SELECT 1 FROM public.repo_notification_logs WHERE repository_id = $1 AND snapshot_id = $2 AND is_test = false LIMIT 1`, [repositoryId, snapshotId]),
  ]);
  return { settings: settingRows[0] ?? null, scorecard: scoreRows[0]?.scorecard ?? null, alreadySent: already.length > 0 };
}

export async function dispatchRepoNotificationIfTriggered(
  pool: pg.Pool,
  params: { readonly repositoryId: string; readonly repositoryFullName: string; readonly userId: string; readonly snapshotId: string; readonly branch: string; readonly commitSha: string; readonly commitMessage: string | null; readonly analysis: StaticAnalysisOutput },
): Promise<void> {
  const { settings, scorecard, alreadySent } = await loadDispatchInputs(pool, params.repositoryId, params.snapshotId);
  if (!settings || !settings.recipient_email || !scorecard || alreadySent) return;

  const secretCount = params.analysis.findings.filter(isSecretFinding).length;
  const triggered = evaluateWorkerNotificationTriggers(settings, {
    overallScore: scorecard.overallScore,
    grade: scorecard.grade,
    secretCount,
    layerViolationCount: Math.round(params.analysis.dependencyGraph.repoVector.violation_total ?? 0),
    circularDependencyCount: params.analysis.repoMetrics.cycleCount,
    criticalOrHighFindingsCount: params.analysis.findings.filter((f) => f.severity === "critical" || f.severity === "high").length,
  });
  console.log(`[gituni-worker] alert check ${params.repositoryFullName}@${params.commitSha.slice(0, 7)}: score=${scorecard.overallScore}, secrets=${secretCount}, matched=${triggered.length}`);
  if (triggered.length === 0) return;

  const { rows: smtpRows } = await pool.query<SmtpRow>(`SELECT enabled, sender_name, smtp_host, smtp_port, smtp_secure, smtp_user, smtp_pass_enc, smtp_pass_iv, smtp_pass_auth_tag FROM public.platform_email_settings WHERE id = 1 LIMIT 1`);
  const smtp = smtpRows[0];
  if (!smtp || !smtp.enabled || !smtp.smtp_user || !smtp.smtp_pass_enc) {
    await recordDeliveryLog(pool, { repositoryId: params.repositoryId, snapshotId: params.snapshotId, userId: params.userId, commitSha: params.commitSha, branch: params.branch, settings, triggerLabels: triggered.map((t) => t.label), status: "failed", errorMessage: "Platform Gmail SMTP is not enabled by the System Administrator." });
    return;
  }

  const payload = buildPayload(settings, { repositoryFullName: params.repositoryFullName, branch: params.branch, commitSha: params.commitSha, commitMessage: params.commitMessage, scorecard }, params.analysis, triggered);
  await deliverEmailAndLog(pool, smtp, payload, { settings, repositoryId: params.repositoryId, snapshotId: params.snapshotId, userId: params.userId });
}
