import type { NextRequest } from "next/server";
import type { AdminFailureBreakdown } from "@gituni/contracts";
import { adminJsonResponse, requireAdminApi } from "@/lib/admin/guard";
import { callAdminRpc } from "@/lib/admin/rpc";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi(request, "api");
  if (!auth.ok) return auth.response;

  const rawDays = Number(request.nextUrl.searchParams.get("days") ?? 7);
  const days = Number.isFinite(rawDays) ? Math.max(1, Math.min(90, Math.floor(rawDays))) : 7;

  const res = await callAdminRpc<AdminFailureBreakdown>(auth.session, "admin_failure_breakdown", {
    p_days: days,
  });
  return res.ok ? adminJsonResponse(res.data) : res.response;
}
