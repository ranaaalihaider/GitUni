import type { NextRequest } from "next/server";
import { ADMIN_CONFIG, type AdminJobSummary } from "@gituni/contracts";
import { adminJsonResponse, requireAdminApi } from "@/lib/admin/guard";
import { callAdminRpc } from "@/lib/admin/rpc";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi(request, "api");
  if (!auth.ok) return auth.response;

  const rawWin = Number(request.nextUrl.searchParams.get("windowHours") ?? 24);
  const windowHours = Number.isFinite(rawWin) ? Math.max(1, Math.min(720, Math.floor(rawWin))) : 24;

  const res = await callAdminRpc<AdminJobSummary>(auth.session, "admin_job_summary", {
    p_window_hours: windowHours,
    p_stale_seconds: ADMIN_CONFIG.jobs.staleHeartbeatSeconds,
    p_stuck_minutes: ADMIN_CONFIG.jobs.stuckProcessingMinutes,
    p_backlog_minutes: ADMIN_CONFIG.jobs.pendingBacklogMinutes,
  });
  return res.ok ? adminJsonResponse(res.data) : res.response;
}
