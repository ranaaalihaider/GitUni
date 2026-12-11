import type {
  NotificationSnapshotMetrics,
  RepoNotificationSettings,
  TriggeredRuleMatch,
} from "@gituni/contracts";

function evaluateSecurityAndScore(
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

export function evaluateWorkerNotificationTriggers(
  settings: RepoNotificationSettings,
  metrics: NotificationSnapshotMetrics,
): readonly TriggeredRuleMatch[] {
  const matches = evaluateSecurityAndScore(settings, metrics);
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
