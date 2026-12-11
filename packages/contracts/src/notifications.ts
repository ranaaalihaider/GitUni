import type { QualityGrade, QualityScorecard } from "./quality";

export type NotificationRuleKey =
  | "secrets_exposed"
  | "no_secrets_exposed"
  | "score_above"
  | "score_below"
  | "layer_violations"
  | "circular_deps"
  | "critical_findings"
  | "every_analysis";

export interface RepoNotificationSettings {
  readonly repository_id: string;
  readonly enabled: boolean;
  readonly recipient_name: string;
  readonly recipient_role: string;
  readonly recipient_email: string;
  readonly notify_secrets_exposed: boolean;
  readonly notify_no_secrets: boolean;
  readonly notify_score_above: boolean;
  readonly score_above_threshold: number;
  readonly notify_score_below: boolean;
  readonly score_below_threshold: number;
  readonly notify_layer_violations: boolean;
  readonly notify_circular_deps: boolean;
  readonly notify_critical_findings: boolean;
  readonly notify_on_every_analysis: boolean;
  readonly updated_at: string | null;
}

export interface RepoNotificationLogItem {
  readonly id: string;
  readonly repository_id: string;
  readonly snapshot_id: string | null;
  readonly commit_sha: string | null;
  readonly branch: string | null;
  readonly recipient_name: string;
  readonly recipient_role: string;
  readonly recipient_email: string;
  readonly triggered_rules: readonly string[];
  readonly is_test: boolean;
  readonly status: "sent" | "failed";
  readonly error_message: string | null;
  readonly sent_at: string;
}

export interface AdminEmailDeliveryLogItem {
  readonly id: string;
  readonly repo_label: string;
  readonly branch: string | null;
  readonly commit_short: string | null;
  readonly recipient_role: string;
  readonly recipient_email_masked: string;
  readonly triggered_rules: readonly string[];
  readonly is_test: boolean;
  readonly status: "sent" | "failed";
  readonly error_message: string | null;
  readonly sent_at: string;
}

export interface AdminEmailSettingsPublic {
  readonly configured: boolean;
  readonly enabled: boolean;
  readonly provider: "gmail" | "smtp";
  readonly sender_name: string;
  readonly smtp_host: string;
  readonly smtp_port: number;
  readonly smtp_secure: boolean;
  readonly smtp_user: string;
  readonly has_password: boolean;
  readonly password_hint: string | null;
  readonly updated_at: string | null;
  readonly last_tested_at: string | null;
  readonly last_test_status: "ok" | "error" | null;
  readonly last_test_error: string | null;
  readonly recent_deliveries: readonly AdminEmailDeliveryLogItem[];
}

export const RECIPIENT_ROLE_PRESETS = [
  "Team Lead",
  "Manager",
  "Engineering Manager",
  "Tech Lead",
  "Project Supervisor",
  "Security Lead",
  "CTO",
] as const;

export interface RepoNotificationSettingsInput {
  readonly enabled: boolean;
  readonly recipient_name: string;
  readonly recipient_role: string;
  readonly recipient_email: string;
  readonly notify_secrets_exposed: boolean;
  readonly notify_no_secrets: boolean;
  readonly notify_score_above: boolean;
  readonly score_above_threshold: number;
  readonly notify_score_below: boolean;
  readonly score_below_threshold: number;
  readonly notify_layer_violations: boolean;
  readonly notify_circular_deps: boolean;
  readonly notify_critical_findings: boolean;
  readonly notify_on_every_analysis: boolean;
}

export interface AdminEmailSettingsInput {
  readonly provider: "gmail" | "smtp";
  readonly enabled: boolean;
  readonly sender_name: string;
  readonly smtp_host: string;
  readonly smtp_port: number;
  readonly smtp_secure: boolean;
  readonly smtp_user: string;
  readonly smtp_password?: string;
}

export interface NotificationSnapshotMetrics {
  readonly overallScore: number;
  readonly grade: QualityGrade;
  readonly secretCount: number;
  readonly layerViolationCount: number;
  readonly circularDependencyCount: number;
  readonly criticalOrHighFindingsCount: number;
}

export interface TriggeredRuleMatch {
  readonly key: NotificationRuleKey;
  readonly label: string;
  readonly detail: string;
  readonly severity: "alert" | "positive" | "info";
}

function evaluateSecurityAndScoreTriggers(
  settings: RepoNotificationSettings,
  metrics: NotificationSnapshotMetrics,
): TriggeredRuleMatch[] {
  const matches: TriggeredRuleMatch[] = [];
  if (settings.notify_secrets_exposed && metrics.secretCount > 0) {
    matches.push({ key: "secrets_exposed", label: "Secrets Exposed", detail: `${metrics.secretCount} exposed secret / credential finding${metrics.secretCount === 1 ? "" : "s"} detected`, severity: "alert" });
  }
  if (settings.notify_no_secrets && metrics.secretCount === 0) {
    matches.push({ key: "no_secrets_exposed", label: "No Secrets Exposed", detail: "Security scan passed with 0 exposed secrets or credentials", severity: "positive" });
  }
  if (settings.notify_score_above && metrics.overallScore >= settings.score_above_threshold) {
    matches.push({ key: "score_above", label: `Score ≥ ${settings.score_above_threshold}`, detail: `Quality score reached ${metrics.overallScore}/100 (target ≥ ${settings.score_above_threshold})`, severity: "positive" });
  }
  if (settings.notify_score_below && metrics.overallScore < settings.score_below_threshold) {
    matches.push({ key: "score_below", label: `Score < ${settings.score_below_threshold}`, detail: `Quality score dropped to ${metrics.overallScore}/100 (below threshold ${settings.score_below_threshold})`, severity: "alert" });
  }
  return matches;
}

export function evaluateNotificationTriggers(
  settings: RepoNotificationSettings,
  metrics: NotificationSnapshotMetrics,
): readonly TriggeredRuleMatch[] {
  const matches = evaluateSecurityAndScoreTriggers(settings, metrics);
  if (settings.notify_layer_violations && metrics.layerViolationCount > 0) {
    matches.push({ key: "layer_violations", label: "Layer Violations", detail: `${metrics.layerViolationCount} architectural layer violation${metrics.layerViolationCount === 1 ? "" : "s"} detected`, severity: "alert" });
  }
  if (settings.notify_circular_deps && metrics.circularDependencyCount > 0) {
    matches.push({ key: "circular_deps", label: "Circular Dependencies", detail: `${metrics.circularDependencyCount} circular dependency cycle${metrics.circularDependencyCount === 1 ? "" : "s"} detected`, severity: "alert" });
  }
  if (settings.notify_critical_findings && metrics.criticalOrHighFindingsCount > 0) {
    matches.push({ key: "critical_findings", label: "Critical / High Findings", detail: `${metrics.criticalOrHighFindingsCount} critical or high-severity finding${metrics.criticalOrHighFindingsCount === 1 ? "" : "s"} flagged`, severity: "alert" });
  }
  if (settings.notify_on_every_analysis) {
    matches.push({ key: "every_analysis", label: "Commit Analysis Completed", detail: `Automated report for every analyzed commit (${metrics.overallScore}/100 · ${metrics.grade.toUpperCase()})`, severity: "info" });
  }
  return matches;
}

export function defaultRepoNotificationSettings(repositoryId: string): RepoNotificationSettings {
  return {
    repository_id: repositoryId,
    enabled: false,
    recipient_name: "",
    recipient_role: "Team Lead",
    recipient_email: "",
    notify_secrets_exposed: true,
    notify_no_secrets: false,
    notify_score_above: false,
    score_above_threshold: 70,
    notify_score_below: true,
    score_below_threshold: 50,
    notify_layer_violations: false,
    notify_circular_deps: false,
    notify_critical_findings: false,
    notify_on_every_analysis: false,
    updated_at: null,
  };
}

export interface RepoReportEmailPayload {
  readonly repositoryFullName: string;
  readonly branch: string;
  readonly commitSha: string;
  readonly commitMessage: string | null;
  readonly analyzedAt: string;
  readonly recipientName: string;
  readonly recipientRole: string;
  readonly recipientEmail: string;
  readonly triggeredRules: readonly TriggeredRuleMatch[];
  readonly isTest: boolean;
  readonly scorecard: QualityScorecard;
  readonly summary: {
    readonly totalFiles: number;
    readonly analyzedFiles: number;
    readonly totalLoc: number;
    readonly totalSloc: number;
    readonly secretCount: number;
    readonly layerViolationCount: number;
    readonly cycleCount: number;
    readonly totalFindings: number;
    readonly findingsBySeverity: Readonly<Record<string, number>>;
    readonly avgCc: number;
    readonly avgCognitive: number;
    readonly avgMi: number;
    readonly techDebtRatio: number;
    readonly duplicationRatio: number;
  };
  readonly secretItems: readonly {
    readonly ruleId: string;
    readonly title: string;
    readonly severity: string;
    readonly path: string;
    readonly lineStart: number | null;
    readonly maskedPreview: string | null;
  }[];
  readonly topFindings: readonly {
    readonly ruleId: string;
    readonly severity: string;
    readonly category: string;
    readonly title: string;
    readonly path: string;
    readonly lineStart: number | null;
  }[];
}
