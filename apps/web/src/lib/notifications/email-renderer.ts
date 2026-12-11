import "server-only";
import nodemailer from "nodemailer";
import type { RepoReportEmailPayload } from "@gituni/contracts";
import type { DecryptedSmtpConfig } from "./smtp-store";
import { generateRepoReportPdf } from "./report-pdf";

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function gradeBadgeStyle(grade: string): { readonly bg: string; readonly color: string; readonly border: string } {
  if (grade === "good") return { bg: "#DCFCE7", color: "#065F46", border: "#059669" };
  if (grade === "average") return { bg: "#FEF0D1", color: "#8A4B00", border: "#E59A00" };
  return { bg: "#FFE4E6", color: "#9F1239", border: "#E11D48" };
}

function renderTriggersListHtml(payload: RepoReportEmailPayload): string {
  return payload.triggeredRules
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
}

function renderMetricsRowHtml(payload: RepoReportEmailPayload): string {
  const badge = gradeBadgeStyle(payload.scorecard.grade);
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px;border-collapse:separate;border-spacing:8px;"><tr>
    <td style="width:25%;padding:12px;background:#FFFFFF;border:1px solid #CFC5B4;border-radius:8px;text-align:center;"><div style="font-size:11px;color:#64748B;text-transform:uppercase;">Score</div><div style="font-size:20px;font-weight:700;color:${badge.color};margin-top:4px;">${payload.scorecard.overallScore}/100</div><div style="display:inline-block;margin-top:4px;padding:2px 8px;border-radius:99px;font-size:11px;font-weight:700;background:${badge.bg};color:${badge.color};border:1px solid ${badge.border};">${escapeHtml(payload.scorecard.gradeLabel)}</div></td>
    <td style="width:25%;padding:12px;background:#FFFFFF;border:1px solid #CFC5B4;border-radius:8px;text-align:center;"><div style="font-size:11px;color:#64748B;text-transform:uppercase;">Secrets</div><div style="font-size:20px;font-weight:700;color:${payload.summary.secretCount > 0 ? "#9F1239" : "#065F46"};margin-top:4px;">${payload.summary.secretCount}</div><div style="font-size:11px;color:#64748B;margin-top:4px;">${payload.summary.secretCount > 0 ? "Exposed" : "Clean"}</div></td>
    <td style="width:25%;padding:12px;background:#FFFFFF;border:1px solid #CFC5B4;border-radius:8px;text-align:center;"><div style="font-size:11px;color:#64748B;text-transform:uppercase;">Architecture</div><div style="font-size:20px;font-weight:700;color:#14213D;margin-top:4px;">${payload.summary.layerViolationCount}</div><div style="font-size:11px;color:#64748B;margin-top:4px;">${payload.summary.cycleCount} cycle(s)</div></td>
    <td style="width:25%;padding:12px;background:#FFFFFF;border:1px solid #CFC5B4;border-radius:8px;text-align:center;"><div style="font-size:11px;color:#64748B;text-transform:uppercase;">Codebase</div><div style="font-size:20px;font-weight:700;color:#14213D;margin-top:4px;">${payload.summary.analyzedFiles}</div><div style="font-size:11px;color:#64748B;margin-top:4px;">${payload.summary.totalLoc.toLocaleString()} LOC</div></td>
  </tr></table>`;
}

export function renderRepoAlertHtml(payload: RepoReportEmailPayload): string {
  const shortSha = payload.commitSha.slice(0, 7);
  const triggersHtml = renderTriggersListHtml(payload);
  const metricsHtml = renderMetricsRowHtml(payload);
  return `<!DOCTYPE html><html lang="en"><body style="margin:0;padding:24px;background:#F1ECE3;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#14213D;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:660px;margin:0 auto;background:#FAF7F2;border:1px solid #CFC5B4;border-radius:12px;overflow:hidden;">
    <tr><td style="background:#14213D;padding:22px 26px;color:#FFFFFF;">
      <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#FFD166;font-weight:700;">GitUni Repository Intelligence${payload.isTest ? " · Test Alert" : ""}</div>
      <h1 style="margin:6px 0 0;font-size:20px;line-height:1.3;color:#FFFFFF;">${escapeHtml(payload.repositoryFullName)}</h1>
      <div style="margin-top:6px;font-size:13px;color:#D6E0F0;font-family:monospace;">${escapeHtml(payload.branch)} @ ${escapeHtml(shortSha)}${payload.commitMessage ? ` — “${escapeHtml(payload.commitMessage.slice(0, 90))}”` : ""}</div>
    </td></tr>
    <tr><td style="padding:24px 26px;">
      <p style="margin:0 0 12px;font-size:15px;line-height:1.6;">Dear <strong>${escapeHtml(payload.recipientRole)} ${escapeHtml(payload.recipientName)}</strong>,</p>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">A new commit analysis has completed for <strong>${escapeHtml(payload.repositoryFullName)}</strong> and matched <strong>${payload.triggeredRules.length}</strong> configured alert checkpoint${payload.triggeredRules.length === 1 ? "" : "s"}.</p>
      <div style="margin:0 0 18px;padding:14px 16px;background:#FFFFFF;border:1px solid #CFC5B4;border-radius:8px;"><div style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#64748B;font-weight:700;margin-bottom:8px;">Triggered Checkpoints</div><ul style="list-style:none;margin:0;padding:0;">${triggersHtml}</ul></div>
      ${metricsHtml}
      <p style="margin:0;font-size:13px;line-height:1.6;color:#334155;">A complete, formatted <strong>PDF Executive Repository Analysis Report</strong> is attached with the 10-metric weighted scorecard, complexity &amp; maintainability stats, security audit summary, and top findings.</p>
    </td></tr>
    <tr><td style="padding:14px 26px;background:#EFE9DE;border-top:1px solid #CFC5B4;font-size:11px;color:#64748B;">Sent automatically by GitUni · Automated Static Analysis &amp; Architecture Governance</td></tr>
  </table></body></html>`;
}

export function renderRepoAlertText(payload: RepoReportEmailPayload): string {
  const triggers = payload.triggeredRules.map((r) => `- [${r.label}] ${r.detail}`).join("\n");
  return [
    `Dear ${payload.recipientRole} ${payload.recipientName},`,
    "",
    `Repository ${payload.repositoryFullName} (${payload.branch} @ ${payload.commitSha.slice(0, 7)}) has a new analysis update.`,
    payload.commitMessage ? `Commit: ${payload.commitMessage}` : "",
    "",
    "Triggered Checkpoints:",
    triggers,
    "",
    `Quality Score: ${payload.scorecard.overallScore}/100 (${payload.scorecard.gradeLabel})`,
    `Exposed Secrets: ${payload.summary.secretCount}`,
    `Layer Violations: ${payload.summary.layerViolationCount} | Cycles: ${payload.summary.cycleCount}`,
    `Files Analyzed: ${payload.summary.analyzedFiles} | Total LOC: ${payload.summary.totalLoc}`,
    "",
    "See the attached PDF report for the complete repository statistics and weighted quality scorecard.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function createSmtpTransport(cfg: DecryptedSmtpConfig) {
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: { user: cfg.user, pass: cfg.password },
  });
}

export async function sendRepoAlertEmail(cfg: DecryptedSmtpConfig, payload: RepoReportEmailPayload): Promise<void> {
  const pdfBuffer = await generateRepoReportPdf(payload);
  const safeRepoSlug = payload.repositoryFullName.replace(/[^a-zA-Z0-9._-]+/g, "-");
  const filename = `${safeRepoSlug}-${payload.commitSha.slice(0, 7)}-report.pdf`;
  const transporter = createSmtpTransport(cfg);

  const subject = `${payload.isTest ? "[TEST] " : ""}[GitUni] ${payload.repositoryFullName} @ ${payload.commitSha.slice(0, 7)} — ${payload.scorecard.gradeLabel} (${payload.scorecard.overallScore}/100)`;

  await transporter.sendMail({
    from: `"${cfg.senderName.replace(/"/g, "")}" <${cfg.user}>`,
    to: payload.recipientEmail,
    subject,
    text: renderRepoAlertText(payload),
    html: renderRepoAlertHtml(payload),
    attachments: [{ filename, content: pdfBuffer, contentType: "application/pdf" }],
  });
}

export async function sendAdminSmtpTestEmail(cfg: DecryptedSmtpConfig, toEmail: string): Promise<void> {
  const transporter = createSmtpTransport(cfg);
  await transporter.verify();
  await transporter.sendMail({
    from: `"${cfg.senderName.replace(/"/g, "")}" <${cfg.user}>`,
    to: toEmail,
    subject: "[GitUni Admin] Gmail SMTP Connection Verified",
    text: `Your GitUni outgoing email configuration (${cfg.user} via ${cfg.host}:${cfg.port}) is verified and ready to send repository alert reports.`,
    html: `<div style="font-family:sans-serif;padding:20px;background:#F1ECE3;color:#14213D;"><div style="max-width:520px;margin:0 auto;background:#FAF7F2;border:1px solid #CFC5B4;border-radius:10px;padding:22px;"><h2 style="margin:0 0 10px;">GitUni Gmail SMTP Connected</h2><p style="margin:0 0 8px;color:#334155;">Outgoing alert emails are verified for <strong>${escapeHtml(cfg.user)}</strong> (${escapeHtml(cfg.host)}:${cfg.port}).</p><p style="margin:0;font-size:12px;color:#64748B;">Repository owners can now receive automated commit reports and PDF scorecards.</p></div></div>`,
  });
}
