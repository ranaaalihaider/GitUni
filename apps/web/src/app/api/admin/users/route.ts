import type { NextRequest } from "next/server";
import type { AdminPagedResult, AdminUserListItem } from "@gituni/contracts";
import { adminUserListQuerySchema } from "@/lib/admin/dto";
import { adminJsonResponse, requireAdminApi } from "@/lib/admin/guard";
import { callAdminRpc } from "@/lib/admin/rpc";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi(request, "api");
  if (!auth.ok) return auth.response;

  const sp = request.nextUrl.searchParams;
  const parsed = adminUserListQuerySchema.safeParse({
    search: sp.get("search") || undefined,
    status: sp.get("status") || undefined,
    category: sp.get("category") || undefined,
    admin: sp.get("admin") || undefined,
    verified: sp.get("verified") || undefined,
    github: sp.get("github") || undefined,
    sort: sp.get("sort") || undefined,
    dir: sp.get("dir") || undefined,
    page: sp.get("page") || undefined,
    pageSize: sp.get("pageSize") || undefined,
  });

  if (!parsed.success) {
    return adminJsonResponse(
      { code: "ADMIN_INVALID_FILTER", message: "Invalid user filter parameters.", requestId: auth.session.requestId },
      422,
    );
  }

  const q = parsed.data;
  const res = await callAdminRpc<AdminPagedResult<AdminUserListItem>>(auth.session, "admin_list_users", {
    p_search: q.search ?? null,
    p_status: q.status ?? null,
    p_category: q.category ?? null,
    p_admin: q.admin ?? null,
    p_verified: q.verified ?? null,
    p_github: q.github ?? null,
    p_sort: q.sort,
    p_dir: q.dir,
    p_page: q.page,
    p_page_size: q.pageSize,
  });
  return res.ok ? adminJsonResponse(res.data) : res.response;
}
