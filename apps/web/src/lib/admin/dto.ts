import { z } from "zod";
import { ADMIN_CONFIG, ADMIN_REASON_CODES, type JobDiagnosticV1 } from "@gituni/contracts";

function stripControlChars(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    out += code < 32 || code === 127 ? " " : input[i];
  }
  return out;
}

export const adminUuidSchema = z.string().uuid();

export const adminReasonTextSchema = z
  .string()
  .transform((v) => stripControlChars(v).trim())
  .refine((v) => v.length >= 10 && v.length <= 500, {
    message: "Reason must be between 10 and 500 characters.",
  });

export const adminSetStatusBodySchema = z.object({
  status: z.enum(["active", "disabled"]),
  reasonCode: z.enum(ADMIN_REASON_CODES),
  reasonText: adminReasonTextSchema,
});

export const adminUserListQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(["active", "disabled"]).optional(),
  category: z.enum(["student", "developer", "recruiter", "none"]).optional(),
  admin: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  verified: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  github: z.enum(["active", "revoked", "disconnected", "error", "none"]).optional(),
  sort: z.enum(["created_at", "last_sign_in_at", "username", "jobs_failed_30d"]).default("created_at"),
  dir: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(ADMIN_CONFIG.pagination.max).default(ADMIN_CONFIG.pagination.default),
});

export const adminJobListQuerySchema = z.object({
  status: z.enum(["pending", "processing", "completed", "failed"]).optional(),
  stage: z.string().trim().max(40).optional(),
  trigger: z.enum(["initial", "reanalysis", "comparison", "retry"]).optional(),
  failureCode: z.string().trim().max(60).optional(),
  user: z.string().trim().max(80).optional(),
  repo: z.string().trim().max(120).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  flag: z.enum(["stale", "stuck"]).optional(),
  sort: z.enum(["created_at", "queued_at", "finished_at", "duration_ms", "status"]).default("created_at"),
  dir: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(ADMIN_CONFIG.pagination.max).default(ADMIN_CONFIG.pagination.default),
});

export const adminAuditListQuerySchema = z.object({
  action: z
    .enum([
      "user_disabled",
      "user_enabled",
      "user_email_revealed",
      "job_diagnostic_viewed",
      "diagnostic_guard_triggered",
      "audit_exported",
      "admin_role_granted",
      "admin_role_revoked",
      "auth_sync_retried",
    ])
    .optional(),
  actor: z.string().uuid().optional(),
  targetUser: z.string().uuid().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(ADMIN_CONFIG.pagination.max).default(ADMIN_CONFIG.pagination.default),
});

const jobDiagnosticSchema = z
  .object({
    schema: z.literal("job_diagnostic/1"),
    failure_code: z.string().regex(/^[A-Z0-9_]{3,60}$/),
    stage: z.string().min(1).max(40),
    error_class: z.enum([
      "RetrievalError",
      "StaticAnalysisError",
      "GraphIntegrityError",
      "PersistError",
      "TimeoutError",
      "UnknownError",
    ]),
    retriable: z.boolean(),
    attempt: z.number().int().min(1).max(3),
    max_attempts: z.number().int().min(1).max(10),
    occurred_at: z.string().min(1).max(64),
    worker: z.object({ id: z.string().max(40), extractor_version: z.string().max(40) }).strict().optional(),
    http: z
      .object({
        status: z.number().int(),
        host: z.string().max(120).optional(),
        request_id: z.string().max(120).optional(),
        rate_limit: z.object({ remaining: z.number().int().optional(), reset_at: z.string().max(64).optional() }).strict().optional(),
      })
      .strict()
      .optional(),
    counts: z
      .object({
        files_discovered: z.number().int().optional(),
        files_extracted: z.number().int().optional(),
        files_skipped: z.number().int().optional(),
        parse_failures: z.number().int().optional(),
        bytes_downloaded: z.number().int().optional(),
      })
      .strict()
      .optional(),
    failing_file: z
      .object({
        path: z.string().max(300).refine((p) => !p.startsWith("/") && !/^[A-Za-z]:/.test(p) && !p.includes("..")),
        line: z.number().int().positive().optional(),
      })
      .strict()
      .optional(),
    limits: z.object({ name: z.string().max(60), limit: z.number(), observed: z.number() }).strict().optional(),
    timings_ms: z.record(z.string(), z.number()).optional(),
    message: z.string().max(500).optional(),
    stack: z.array(z.string().max(160)).max(12).optional(),
    redaction: z.object({ rules_hit: z.number().int().min(0), guard_hit: z.boolean(), truncated: z.boolean() }).strict(),
  })
  .strict();

export function validateJobDiagnosticV1(raw: unknown): JobDiagnosticV1 | null {
  const parsed = jobDiagnosticSchema.safeParse(raw);
  if (!parsed.success) return null;
  if (JSON.stringify(parsed.data).length > 8192) return null;
  return parsed.data as JobDiagnosticV1;
}
