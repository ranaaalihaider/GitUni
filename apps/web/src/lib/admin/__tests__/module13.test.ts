import type { AdminAuditItem, AdminJobDetail } from "@gituni/contracts";
import { escapeCsvCell, serializeAuditCsv } from "../csv";
import { adminSetStatusBodySchema, validateJobDiagnosticV1 } from "../dto";
import { evaluateJobFlags, evaluateQueueHealth } from "../health";
import { formatRepoLabel, maskEmail } from "../masking";
import { applyAdminJobPayloadGuard, containsSourceLikeCode } from "../payload-guard";
import { checkAdminRateLimit, resetAdminRateLimitsForTest } from "../rate-limit";

describe("Module 13 Admin Unit Tests (TC-M13-U-*)", () => {
  test("TC-M13-U-02: reason code and text validation (RL-ADM-06)", () => {
    expect(adminSetStatusBodySchema.safeParse({ status: "disabled", reasonCode: "policy_violation", reasonText: "Too short" }).success).toBe(false);
    expect(adminSetStatusBodySchema.safeParse({ status: "disabled", reasonCode: "bad_code", reasonText: "Valid reason length over 10 chars" }).success).toBe(false);
    const ok = adminSetStatusBodySchema.safeParse({
      status: "disabled",
      reasonCode: "policy_violation",
      reasonText: "  Repeated abuse\x07 detected on queue  ",
    });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.reasonText).toBe("Repeated abuse  detected on queue");
  });

  test("TC-M13-U-03: email masking preserves domain and masks local part", () => {
    expect(maskEmail("alice@example.com")).toBe("al***@example.com");
    expect(maskEmail("a@example.com")).toBe("a***@example.com");
    expect(maskEmail("bob+tag@uni.edu.pk")).toBe("bo***@uni.edu.pk");
    expect(maskEmail(null)).toBe("***");
  });

  test("TC-M13-U-05/06: source-like block detector and read-time payload guard", () => {
    const codeSnippet = [
      "import prisma from '@/lib/prisma';",
      "export async function GET() {",
      "  const rows = await prisma.user.findMany();",
      "  return rows;",
      "}",
    ].join("\n");
    expect(containsSourceLikeCode(codeSnippet)).toBe(true);
    expect(containsSourceLikeCode("GitHub API returned 403; retry after reset window.")).toBe(false);

    const sampleJob: AdminJobDetail = {
      id: "00000000-0000-4000-8000-000000000001",
      status: "failed",
      stage: "retrieving",
      progress: 10,
      trigger: "initial",
      attempt: 1,
      branch: "main",
      commit_short: "abcdef1",
      repo: { id_short: "12345678", label: "private · 12345678", is_private: true },
      user: { id: "00000000-0000-4000-8000-000000000002", username: "dev1" },
      queued_at: "2026-12-11T00:00:00Z",
      started_at: "2026-12-11T00:00:01Z",
      finished_at: "2026-12-11T00:00:05Z",
      queue_wait_ms: 1000,
      duration_ms: 4000,
      worker_short: "worker-1",
      heartbeat_age_s: null,
      is_stale: false,
      is_stuck: false,
      is_retriable: true,
      failure_code: "GITHUB_UNAVAILABLE",
      failure_message: "Token ghp_CANARY987654321000 leaked in test",
      parent_job_id: null,
      retry_chain: [],
      stage_timings: {},
      snapshot_persisted: false,
      events: [{ ts: "2026-12-11T00:00:05Z", stage: "retrieving", level: "error", code: "GITHUB_UNAVAILABLE", message: codeSnippet, data: {} }],
      diagnostic: {
        schema: "job_diagnostic/1",
        failure_code: "GITHUB_UNAVAILABLE",
        stage: "retrieving",
        error_class: "RetrievalError",
        retriable: true,
        attempt: 1,
        max_attempts: 3,
        occurred_at: "2026-12-11T00:00:05Z",
        message: "Failed with Bearer secretTokenValue1234567890",
        redaction: { rules_hit: 0, guard_hit: false, truncated: false },
      },
      diagnostic_status: "present",
    };

    const guarded = applyAdminJobPayloadGuard(sampleJob);
    expect(guarded.guardTriggered).toBe(true);
    expect(guarded.detail.diagnostic_status).toBe("guard_filtered");
    expect(JSON.stringify(guarded.detail)).not.toContain("ghp_CANARY");
    expect(JSON.stringify(guarded.detail)).not.toContain("prisma.user.findMany");
    expect(JSON.stringify(guarded.detail)).not.toContain("secretTokenValue1234567890");

    // Fail-closed on guard exception
    const failClosed = applyAdminJobPayloadGuard(sampleJob, () => {
      throw new Error("Simulated guard crash");
    });
    expect(failClosed.guardTriggered).toBe(true);
    expect(failClosed.detail.diagnostic).toBeNull();
    expect(failClosed.detail.diagnostic_status).toBe("guard_filtered");
  });

  test("TC-M13-U-07: CSV exporter neutralises formula injection prefixes", () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-2")).toBe("'-2");
    expect(escapeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");

    const row: AdminAuditItem = {
      id: "id-1",
      seq: 1,
      created_at: "2026-12-11T00:00:00Z",
      source: "admin_ui",
      actor_label: "admin1",
      action: "user_disabled",
      target_type: "user",
      target_label: "target1",
      reason_code: "policy_violation",
      reason_text: "=malicious, \"quoted\"",
      before_state: { account_status: "active" },
      after_state: { account_status: "disabled" },
      meta: {},
    };
    const csv = serializeAuditCsv([row]);
    expect(csv).toContain("\"'=malicious, \"\"quoted\"\"\"");
  });

  test("TC-M13-U-08: job flags and queue health thresholds (RL-ADM-13/14)", () => {
    expect(evaluateJobFlags({ status: "processing", heartbeatAgeSeconds: 119, runningMinutes: 14, pendingMinutes: null })).toEqual({ isStale: false, isStuck: false });
    expect(evaluateJobFlags({ status: "processing", heartbeatAgeSeconds: 121, runningMinutes: 16, pendingMinutes: null })).toEqual({ isStale: true, isStuck: true });
    expect(evaluateJobFlags({ status: "pending", heartbeatAgeSeconds: null, runningMinutes: null, pendingMinutes: 11 })).toEqual({ isStale: false, isStuck: true });

    expect(evaluateQueueHealth({ pending: 0, staleCount: 0, oldestPendingAgeSeconds: null, completedWindow: 6, failedWindow: 3, hasRecentWorkerActivity: false })).toBe("healthy");
    expect(evaluateQueueHealth({ pending: 2, staleCount: 0, oldestPendingAgeSeconds: 30, completedWindow: 5, failedWindow: 0, hasRecentWorkerActivity: false })).toBe("down");
    expect(evaluateQueueHealth({ pending: 0, staleCount: 0, oldestPendingAgeSeconds: null, completedWindow: 6, failedWindow: 4, hasRecentWorkerActivity: true })).toBe("degraded");
  });

  test("TC-M13-U-09/10: repo label masking, diagnostic schema validation, and rate limits", () => {
    expect(formatRepoLabel("abcdef12-0000-0000-0000-000000000000", "org/secret-proj", true)).toBe("private · abcdef12");
    expect(formatRepoLabel("abcdef12-0000-0000-0000-000000000000", "org/public-proj", false)).toBe("org/public-proj");

    expect(
      validateJobDiagnosticV1({
        schema: "job_diagnostic/1",
        failure_code: "GITHUB_RATE_LIMITED",
        stage: "retrieving",
        error_class: "RetrievalError",
        retriable: true,
        attempt: 1,
        max_attempts: 3,
        occurred_at: "2026-12-11T00:00:00Z",
        failing_file: { path: "src/app/page.tsx", line: 12 },
        redaction: { rules_hit: 0, guard_hit: false, truncated: false },
      }),
    ).not.toBeNull();
    expect(
      validateJobDiagnosticV1({
        schema: "job_diagnostic/1",
        failure_code: "GITHUB_RATE_LIMITED",
        stage: "retrieving",
        error_class: "RetrievalError",
        retriable: true,
        attempt: 1,
        max_attempts: 3,
        occurred_at: "2026-12-11T00:00:00Z",
        failing_file: { path: "/etc/passwd" },
        redaction: { rules_hit: 0, guard_hit: false, truncated: false },
      }),
    ).toBeNull();

    resetAdminRateLimitsForTest();
    for (let i = 0; i < 5; i += 1) {
      expect(checkAdminRateLimit("admin-1", "reveal_email", 1000)).toBe(true);
    }
    expect(checkAdminRateLimit("admin-1", "reveal_email", 1000)).toBe(false);
  });
});
