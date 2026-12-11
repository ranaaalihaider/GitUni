import PDFDocument from "pdfkit";
import type { RepoReportEmailPayload } from "@gituni/contracts";

const COLORS = {
  navy: "#14213D",
  amber: "#E59A00",
  linen: "#F7F4EE",
  border: "#D4CBB8",
  text: "#1E293B",
  muted: "#64748B",
  green: "#059669",
  red: "#DC2626",
  white: "#FFFFFF",
} as const;

function gradeColor(grade: string): string {
  if (grade === "good") return COLORS.green;
  if (grade === "average") return COLORS.amber;
  return COLORS.red;
}

function drawHeaderBanner(doc: PDFKit.PDFDocument, payload: RepoReportEmailPayload): void {
  doc.rect(0, 0, doc.page.width, 94).fill(COLORS.navy);
  doc.fillColor(COLORS.white).font("Helvetica-Bold").fontSize(20).text("GitUni", 42, 24);
  doc.fillColor("#FFD166").font("Helvetica-Bold").fontSize(20).text(" · Analysis Report", 107, 24);
  doc
    .fillColor("#CBD5E1")
    .font("Helvetica")
    .fontSize(10)
    .text(
      `${payload.repositoryFullName}  |  ${payload.branch} @ ${payload.commitSha.slice(0, 7)}${payload.isTest ? "  |  TEST REPORT" : ""}`,
      42,
      54,
    );
  doc
    .fillColor("#94A3B8")
    .fontSize(8.5)
    .text(`Generated ${payload.analyzedAt.slice(0, 19).replace("T", " ")} UTC`, 42, 70);
  doc.y = 110;
}

function drawRecipientAndTriggers(doc: PDFKit.PDFDocument, payload: RepoReportEmailPayload): void {
  const startY = doc.y;
  doc.roundedRect(42, startY, doc.page.width - 84, 56, 6).fillAndStroke(COLORS.linen, COLORS.border);
  doc.fillColor(COLORS.navy).font("Helvetica-Bold").fontSize(10.5).text(`Prepared for: ${payload.recipientRole} ${payload.recipientName}`, 54, startY + 10);
  doc.fillColor(COLORS.muted).font("Helvetica").fontSize(9).text(`Recipient Email: ${payload.recipientEmail}`, 54, startY + 25);
  const commitLine = payload.commitMessage ? `Commit: "${payload.commitMessage.slice(0, 88)}"` : `Commit SHA: ${payload.commitSha}`;
  doc.fillColor(COLORS.text).font("Helvetica").fontSize(9).text(commitLine, 54, startY + 39);
  doc.y = startY + 68;

  if (payload.triggeredRules.length > 0) {
    doc.fillColor(COLORS.navy).font("Helvetica-Bold").fontSize(11).text("Triggered Alert Checkpoints", 42, doc.y);
    doc.moveDown(0.35);
    for (const r of payload.triggeredRules) {
      const bulletColor = r.severity === "alert" ? COLORS.red : r.severity === "positive" ? COLORS.green : COLORS.navy;
      doc.fillColor(bulletColor).font("Helvetica-Bold").fontSize(9.5).text(`• [${r.label}] `, 48, doc.y, { continued: true });
      doc.fillColor(COLORS.text).font("Helvetica").text(r.detail);
    }
    doc.moveDown(0.6);
  }
}

function drawKpiStrip(doc: PDFKit.PDFDocument, payload: RepoReportEmailPayload): void {
  const y = doc.y;
  const boxes = [
    { label: "QUALITY SCORE", value: `${payload.scorecard.overallScore}/100`, sub: payload.scorecard.gradeLabel, accent: gradeColor(payload.scorecard.grade) },
    { label: "SECRETS EXPOSED", value: String(payload.summary.secretCount), sub: payload.summary.secretCount === 0 ? "Clean" : "Action Needed", accent: payload.summary.secretCount === 0 ? COLORS.green : COLORS.red },
    { label: "LAYER VIOLATIONS", value: String(payload.summary.layerViolationCount), sub: `${payload.summary.cycleCount} cycle(s)`, accent: payload.summary.layerViolationCount === 0 ? COLORS.green : COLORS.red },
    { label: "CODEBASE SIZE", value: `${payload.summary.analyzedFiles} files`, sub: `${payload.summary.totalLoc.toLocaleString()} LOC`, accent: COLORS.navy },
  ];
  const gap = 8;
  const boxW = (doc.page.width - 84 - gap * 3) / 4;
  boxes.forEach((b, i) => {
    const x = 42 + i * (boxW + gap);
    doc.roundedRect(x, y, boxW, 56, 5).fillAndStroke(COLORS.white, COLORS.border);
    doc.fillColor(COLORS.muted).font("Helvetica-Bold").fontSize(7.5).text(b.label, x + 8, y + 8, { width: boxW - 16 });
    doc.fillColor(b.accent).font("Helvetica-Bold").fontSize(15).text(b.value, x + 8, y + 20, { width: boxW - 16 });
    doc.fillColor(COLORS.muted).font("Helvetica").fontSize(8).text(b.sub, x + 8, y + 40, { width: boxW - 16 });
  });
  doc.y = y + 70;
}

function drawScorecardTable(doc: PDFKit.PDFDocument, payload: RepoReportEmailPayload): void {
  doc.fillColor(COLORS.navy).font("Helvetica-Bold").fontSize(11.5).text("Weighted Static Analysis Quality Scorecard", 42, doc.y);
  doc.moveDown(0.4);
  const cols = [42, 222, 338, 428, 488, 553];
  const headerY = doc.y;
  doc.rect(42, headerY, doc.page.width - 84, 18).fill(COLORS.navy);
  doc.fillColor(COLORS.white).font("Helvetica-Bold").fontSize(8);
  doc.text("Metric", cols[0]! + 5, headerY + 5, { width: 175 });
  doc.text("Measured Value", cols[1]! + 4, headerY + 5, { width: 112 });
  doc.text("Healthy Range", cols[2]! + 4, headerY + 5, { width: 86 });
  doc.text("Sub-Score", cols[3]! + 4, headerY + 5, { width: 56 });
  doc.text("Weight", cols[4]! + 4, headerY + 5, { width: 60 });
  doc.y = headerY + 20;

  for (const [idx, p] of payload.scorecard.parameters.entries()) {
    if (doc.y > doc.page.height - 90) doc.addPage();
    const rowY = doc.y;
    if (idx % 2 === 1) doc.rect(42, rowY, doc.page.width - 84, 18).fill(COLORS.linen);
    doc.fillColor(COLORS.text).font("Helvetica").fontSize(8.2);
    doc.text(p.name, cols[0]! + 5, rowY + 4, { width: 175, ellipsis: true, lineBreak: false });
    doc.text(p.measuredDisplay, cols[1]! + 4, rowY + 4, { width: 112, ellipsis: true, lineBreak: false });
    doc.fillColor(COLORS.muted).text(p.normalRange, cols[2]! + 4, rowY + 4, { width: 86, ellipsis: true, lineBreak: false });
    const scoreText = p.exempt ? "Exempt" : `${p.subScore}/100`;
    doc.fillColor(p.exempt ? COLORS.muted : p.status === "optimal" ? COLORS.green : p.status === "acceptable" ? COLORS.amber : COLORS.red);
    doc.font("Helvetica-Bold").text(scoreText, cols[3]! + 4, rowY + 4, { width: 56 });
    doc.fillColor(COLORS.text).font("Helvetica").text(`${p.weightPercent}%`, cols[4]! + 4, rowY + 4, { width: 60 });
    doc.y = rowY + 18;
  }
  doc.moveDown(0.7);
}

function drawSecretsAndFindings(doc: PDFKit.PDFDocument, payload: RepoReportEmailPayload): void {
  if (doc.y > doc.page.height - 150) doc.addPage();
  doc.fillColor(COLORS.navy).font("Helvetica-Bold").fontSize(11.5).text("Security & Findings Breakdown", 42, doc.y);
  doc.moveDown(0.35);

  const sev = payload.summary.findingsBySeverity;
  doc
    .fillColor(COLORS.text)
    .font("Helvetica")
    .fontSize(9)
    .text(
      `Total Findings: ${payload.summary.totalFindings}  (Critical: ${sev.critical ?? 0}, High: ${sev.high ?? 0}, Medium: ${sev.medium ?? 0}, Low: ${sev.low ?? 0})  ·  Avg CC: ${payload.summary.avgCc.toFixed(2)}  ·  Avg MI: ${payload.summary.avgMi.toFixed(1)}  ·  Tech Debt: ${payload.summary.techDebtRatio.toFixed(1)}%  ·  Duplication: ${payload.summary.duplicationRatio.toFixed(1)}%`,
      42,
      doc.y,
      { width: doc.page.width - 84 },
    );
  doc.moveDown(0.5);

  if (payload.secretItems.length > 0) {
    doc.fillColor(COLORS.red).font("Helvetica-Bold").fontSize(10).text(`Exposed Secrets / Credentials (${payload.secretItems.length}) — Values Redacted`, 42, doc.y);
    doc.moveDown(0.25);
    for (const s of payload.secretItems.slice(0, 12)) {
      if (doc.y > doc.page.height - 65) doc.addPage();
      const loc = s.lineStart ? `${s.path}:${s.lineStart}` : s.path;
      doc.fillColor(COLORS.text).font("Helvetica").fontSize(8.5).text(`• [${s.severity.toUpperCase()}] ${s.title} (${s.ruleId}) — ${loc}${s.maskedPreview ? ` · ${s.maskedPreview}` : ""}`, 48, doc.y, { width: doc.page.width - 96 });
    }
    doc.moveDown(0.5);
  }

  if (payload.topFindings.length > 0) {
    if (doc.y > doc.page.height - 120) doc.addPage();
    doc.fillColor(COLORS.navy).font("Helvetica-Bold").fontSize(10).text(`Top Code & Architecture Findings (showing ${Math.min(12, payload.topFindings.length)} of ${payload.summary.totalFindings})`, 42, doc.y);
    doc.moveDown(0.25);
    for (const f of payload.topFindings.slice(0, 12)) {
      if (doc.y > doc.page.height - 65) doc.addPage();
      const loc = f.lineStart ? `${f.path}:${f.lineStart}` : f.path;
      doc.fillColor(COLORS.text).font("Helvetica").fontSize(8.5).text(`• [${f.severity.toUpperCase()} · ${f.category}] ${f.title} — ${loc}`, 48, doc.y, { width: doc.page.width - 96 });
    }
  }
}

export async function generateRepoReportPdf(payload: RepoReportEmailPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 42, info: { Title: `GitUni Report - ${payload.repositoryFullName}`, Author: "GitUni Static Analysis Engine" } });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    drawHeaderBanner(doc, payload);
    drawRecipientAndTriggers(doc, payload);
    drawKpiStrip(doc, payload);
    drawScorecardTable(doc, payload);
    drawSecretsAndFindings(doc, payload);

    doc.moveDown(1);
    doc.fillColor(COLORS.muted).font("Helvetica").fontSize(8).text("Generated automatically by GitUni Static Analysis Platform. Raw secret literals are never included in reports.", 42, doc.y, { align: "center", width: doc.page.width - 84 });
    doc.end();
  });
}
