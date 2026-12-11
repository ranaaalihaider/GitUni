import type { NextRequest } from "next/server";
import type { AdminAuditItem, AdminPagedResult } from "@gituni/contracts";
import { adminAuditListQuerySchema } from "@/lib/admin/dto";
import { adminJsonResponse, requireAdminApi } from "@/lib/admin/guard";
import { callAdminRpc } from "@/lib/admin/rpc";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi(request, "api");
  if (!auth.ok) return auth.response;

  const sp = request.nextUrl.searchParams;
  const parsed = adminAuditListQuerySchema.safeParse({
    action: sp.get("action") || undefined,
    actor: sp.get("actor") || undefined,
    targetUser: sp.get("targetUser") || undefined,
    from: sp.get("from") || undefined,
    to: sp.get("to") || undefined,
    page: sp.get("page") || undefined,
    pageSize: sp.get("pageSize") || undefined,
  });

  if (!parsed.success) {
    return adminJsonResponse(
      { code: "ADMIN_INVALID_FILTER", message: "Invalid audit filter parameters.", requestId: auth.session.requestId },
      422,
    );
  }

  const q = parsed.data;
  const res = await callAdminRpc<AdminPagedResult<AdminAuditItem>>(auth.session, "admin_list_audit", {
    p_action: q.action ?? null,
    p_actor: q.actor ?? null,
    p_target_user: q.targetUser ?? null,
    p_from: q.from ?? null,
    p_to: q.to ?? null,
    p_page: q.page,
    p_page_size: q.pageSize,
  });
  return res.ok ? adminJsonResponse(res.data) : res.response;
}
