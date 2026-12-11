import type { NextRequest } from "next/server";
import type { AdminUserDetail } from "@gituni/contracts";
import { adminUuidSchema } from "@/lib/admin/dto";
import { adminJsonResponse, requireAdminApi } from "@/lib/admin/guard";
import { callAdminRpc } from "@/lib/admin/rpc";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const auth = await requireAdminApi(request, "api");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!adminUuidSchema.safeParse(id).success) {
    return adminJsonResponse(
      { code: "ADMIN_INVALID_FILTER", message: "Invalid user identifier.", requestId: auth.session.requestId },
      422,
    );
  }

  const res = await callAdminRpc<AdminUserDetail>(auth.session, "admin_get_user", { p_user_id: id });
  return res.ok ? adminJsonResponse(res.data) : res.response;
}
