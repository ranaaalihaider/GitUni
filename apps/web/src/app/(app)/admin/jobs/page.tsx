import {
  ADMIN_CONFIG,
  type AdminJobListItem,
  type AdminJobSummary,
  type AdminPagedResult,
} from "@gituni/contracts";
import { requireAdminPage } from "@/lib/admin/guard";
import { AdminJobsWorkspace } from "@/features/admin/jobs/AdminJobsWorkspace";

export const dynamic = "force-dynamic";

export default async function AdminJobsPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly status?: string }>;
}) {
  const session = await requireAdminPage();
  const sp = await searchParams;
  const initialStatus = sp.status && ["pending", "processing", "completed", "failed"].includes(sp.status) ? sp.status : "";

  const [summaryRes, listRes] = await Promise.all([
    session.supabase.rpc("admin_job_summary", {
      p_window_hours: 24,
      p_stale_seconds: ADMIN_CONFIG.jobs.staleHeartbeatSeconds,
      p_stuck_minutes: ADMIN_CONFIG.jobs.stuckProcessingMinutes,
      p_backlog_minutes: ADMIN_CONFIG.jobs.pendingBacklogMinutes,
    }),
    session.supabase.rpc("admin_list_jobs", {
      p_status: initialStatus || null,
      p_sort: "created_at",
      p_dir: "desc",
      p_page: 1,
      p_page_size: 25,
    }),
  ]);

  return (
    <AdminJobsWorkspace
      initialSummary={summaryRes.data as AdminJobSummary}
      initialPage={listRes.data as AdminPagedResult<AdminJobListItem>}
      initialStatus={initialStatus}
    />
  );
}
