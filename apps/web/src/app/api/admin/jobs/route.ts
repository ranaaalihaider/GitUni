import type { NextRequest } from "next/server";
import { ADMIN_CONFIG, type AdminJobListItem, type AdminPagedResult } from "@gituni/contracts";
import { adminJobListQuerySchema } from "@/lib/admin/dto";
import { adminJsonResponse, requireAdminApi } from "@/lib/admin/guard";
import { callAdminRpc } from "@/lib/admin/rpc";

export const dynamic = "force-dynamic";

function extractQueryRecord(sp: URLSearchParams): Record<string, string | undefined> {
  const keys = ["status", "stage", "trigger", "failureCode", "user", "repo", "from", "to", "flag", "sort", "dir", "page", "pageSize"];
  const rec: Record<string, string | undefined> = {};
  for (const k of keys) {
    const val = sp.get(k);
    if (val) rec[k] = val;
  }
  return rec;
}

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi(request, "api");
  if (!auth.ok) return auth.response;

  const parsed = adminJobListQuerySchema.safeParse(extractQueryRecord(request.nextUrl.searchParams));
  if (!parsed.success) {
    return adminJsonResponse(
      { code: "ADMIN_INVALID_FILTER", message: "Invalid job filter parameters.", requestId: auth.session.requestId },
      422,
    );
  }

  const q = parsed.data;
  const res = await callAdminRpc<AdminPagedResult<AdminJobListItem>>(auth.session, "admin_list_jobs", {
    p_status: q.status ?? null,
    p_stage: q.stage ?? null,
    p_trigger: q.trigger ?? null,
    p_failure_code: q.failureCode ?? null,
    p_user: q.user ?? null,
    p_repo: q.repo ?? null,
    p_from: q.from ?? null,
    p_to: q.to ?? null,
    p_flag: q.flag ?? null,
    p_sort: q.sort,
    p_dir: q.dir,
    p_page: q.page,
    p_page_size: q.pageSize,
    p_stale_seconds: ADMIN_CONFIG.jobs.staleHeartbeatSeconds,
    p_stuck_minutes: ADMIN_CONFIG.jobs.stuckProcessingMinutes,
  });
  return res.ok ? adminJsonResponse(res.data) : res.response;
}
