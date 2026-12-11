import {
  ADMIN_CONFIG,
  type AdminAuditItem,
  type AdminFailureBreakdown,
  type AdminJobListItem,
  type AdminJobSummary,
  type AdminPagedResult,
  type AdminUserStats,
} from "@gituni/contracts";
import { requireAdminPage } from "@/lib/admin/guard";
import { AdminOverviewWorkspace } from "@/features/admin/overview/AdminOverviewWorkspace";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const session = await requireAdminPage();
  const [statsRes, summaryRes, failRes, auditRes, breakRes] = await Promise.all([
    session.supabase.rpc("admin_user_stats"),
    session.supabase.rpc("admin_job_summary", {
      p_window_hours: 24,
      p_stale_seconds: ADMIN_CONFIG.jobs.staleHeartbeatSeconds,
      p_stuck_minutes: ADMIN_CONFIG.jobs.stuckProcessingMinutes,
      p_backlog_minutes: ADMIN_CONFIG.jobs.pendingBacklogMinutes,
    }),
    session.supabase.rpc("admin_list_jobs", {
      p_status: "failed",
      p_sort: "created_at",
      p_dir: "desc",
      p_page: 1,
      p_page_size: 5,
    }),
    session.supabase.rpc("admin_list_audit", { p_page: 1, p_page_size: 10 }),
    session.supabase.rpc("admin_failure_breakdown", { p_days: 7 }),
  ]);

  const userStats = statsRes.data as AdminUserStats;
  const jobSummary = summaryRes.data as AdminJobSummary;
  const recentFailures = ((failRes.data as AdminPagedResult<AdminJobListItem> | null)?.items ?? []);
  const recentAudit = ((auditRes.data as AdminPagedResult<AdminAuditItem> | null)?.items ?? []);
  const failureBreakdown = (breakRes.data as AdminFailureBreakdown | null) ?? { by_code: [], by_stage: [], by_day: [] };

  return (
    <AdminOverviewWorkspace
      userStats={userStats}
      jobSummary={jobSummary}
      recentFailures={recentFailures}
      recentAudit={recentAudit}
      failureBreakdown={failureBreakdown}
    />
  );
}
