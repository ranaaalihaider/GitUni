import { z } from "zod";

export const repoNotificationSettingsSchema = z
  .object({
    enabled: z.boolean(),
    recipient_name: z.string().trim().max(120),
    recipient_role: z.string().trim().max(80),
    recipient_email: z.string().trim().max(254),
    notify_secrets_exposed: z.boolean(),
    notify_no_secrets: z.boolean(),
    notify_score_above: z.boolean(),
    score_above_threshold: z.number().int().min(1).max(100),
    notify_score_below: z.boolean(),
    score_below_threshold: z.number().int().min(1).max(100),
    notify_layer_violations: z.boolean(),
    notify_circular_deps: z.boolean(),
    notify_critical_findings: z.boolean(),
    notify_on_every_analysis: z.boolean(),
  })
  .superRefine((val, ctx) => {
    if (val.enabled || val.recipient_email.length > 0) {
      if (!z.string().email().safeParse(val.recipient_email).success) {
        ctx.addIssue({ code: "custom", path: ["recipient_email"], message: "Enter a valid recipient email address." });
      }
    }
    if (val.enabled && val.recipient_name.length < 2) {
      ctx.addIssue({ code: "custom", path: ["recipient_name"], message: "Enter the recipient's name (at least 2 characters)." });
    }
    if (val.enabled && val.recipient_role.length < 2) {
      ctx.addIssue({ code: "custom", path: ["recipient_role"], message: "Enter the recipient's role (e.g., Team Lead, Manager)." });
    }
    const anyRule =
      val.notify_secrets_exposed ||
      val.notify_no_secrets ||
      val.notify_score_above ||
      val.notify_score_below ||
      val.notify_layer_violations ||
      val.notify_circular_deps ||
      val.notify_critical_findings ||
      val.notify_on_every_analysis;
    if (val.enabled && !anyRule) {
      ctx.addIssue({ code: "custom", path: ["enabled"], message: "Select at least one alert checkpoint before enabling." });
    }
  });

export const adminEmailSettingsSchema = z.object({
  provider: z.enum(["gmail", "smtp"]).default("gmail"),
  enabled: z.boolean(),
  sender_name: z.string().trim().min(1, "Enter a sender name.").max(100),
  smtp_host: z.string().trim().min(3, "Enter an SMTP host.").max(200),
  smtp_port: z.number().int().min(1).max(65535),
  smtp_secure: z.boolean(),
  smtp_user: z.string().trim().email("Enter a valid Gmail / SMTP email address."),
  smtp_password: z.string().trim().max(256).optional(),
});

export const adminEmailTestSchema = z.object({
  to_email: z.string().trim().email("Enter a valid recipient email address for the test.").optional(),
});
