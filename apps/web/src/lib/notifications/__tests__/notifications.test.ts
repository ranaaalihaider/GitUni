import {
  defaultRepoNotificationSettings,
  evaluateNotificationTriggers,
} from "@gituni/contracts";
import { adminEmailSettingsSchema, repoNotificationSettingsSchema } from "../validation";

describe("Repository Alert Notifications", () => {
  test("evaluates single and multi-checkpoint triggers accurately", () => {
    const settings = {
      ...defaultRepoNotificationSettings("repo-1"),
      enabled: true,
      recipient_name: "Ahmad Ali",
      recipient_role: "Team Lead",
      recipient_email: "ahmad@example.com",
      notify_secrets_exposed: true,
      notify_no_secrets: false,
      notify_score_above: true,
      score_above_threshold: 70,
      notify_score_below: true,
      score_below_threshold: 50,
      notify_layer_violations: true,
      notify_circular_deps: true,
      notify_critical_findings: true,
      notify_on_every_analysis: false,
    };

    const dirtyMatches = evaluateNotificationTriggers(settings, {
      overallScore: 42,
      grade: "bad",
      secretCount: 3,
      layerViolationCount: 2,
      circularDependencyCount: 1,
      criticalOrHighFindingsCount: 4,
    });
    expect(dirtyMatches.map((m) => m.key)).toEqual([
      "secrets_exposed",
      "score_below",
      "layer_violations",
      "circular_deps",
      "critical_findings",
    ]);

    const cleanMatches = evaluateNotificationTriggers(
      { ...settings, notify_no_secrets: true },
      {
        overallScore: 88,
        grade: "good",
        secretCount: 0,
        layerViolationCount: 0,
        circularDependencyCount: 0,
        criticalOrHighFindingsCount: 0,
      },
    );
    expect(cleanMatches.map((m) => m.key)).toEqual(["no_secrets_exposed", "score_above"]);
  });

  test("validates recipient fields and at least one checkpoint when enabled", () => {
    const invalid = repoNotificationSettingsSchema.safeParse({
      ...defaultRepoNotificationSettings("repo-1"),
      enabled: true,
      recipient_name: "",
      recipient_role: "Manager",
      recipient_email: "not-an-email",
      notify_secrets_exposed: false,
      notify_score_below: false,
    });
    expect(invalid.success).toBe(false);

    const valid = repoNotificationSettingsSchema.safeParse({
      ...defaultRepoNotificationSettings("repo-1"),
      enabled: true,
      recipient_name: "Ahmad Ali",
      recipient_role: "Team Lead",
      recipient_email: "ahmad@example.com",
      notify_score_above: true,
      score_above_threshold: 70,
    });
    expect(valid.success).toBe(true);
  });

  test("validates Admin Gmail SMTP input schema", () => {
    const ok = adminEmailSettingsSchema.safeParse({
      provider: "gmail",
      enabled: true,
      sender_name: "GitUni Alerts",
      smtp_host: "smtp.gmail.com",
      smtp_port: 465,
      smtp_secure: true,
      smtp_user: "alerts@gmail.com",
      smtp_password: "abcd efgh ijkl mnop",
    });
    expect(ok.success).toBe(true);

    const bad = adminEmailSettingsSchema.safeParse({
      provider: "gmail",
      enabled: true,
      sender_name: "GitUni Alerts",
      smtp_host: "smtp.gmail.com",
      smtp_port: 465,
      smtp_secure: true,
      smtp_user: "not-a-gmail",
    });
    expect(bad.success).toBe(false);
  });
});
