import type { NextRequest } from "next/server";
import { adminUuidSchema } from "@/lib/admin/dto";
import { adminJsonResponse, requireAdminApi } from "@/lib/admin/guard";
import { callAdminRpc } from "@/lib/admin/rpc";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const auth = await requireAdminApi(request, "reveal_email");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!adminUuidSchema.safeParse(id).success) {
    return adminJsonResponse(
      { code: "ADMIN_INVALID_FILTER", message: "Invalid user identifier.", requestId: auth.session.requestId },
      422,
    );
  }

  const res = await callAdminRpc<{ readonly email: string }>(auth.session, "admin_reveal_user_email", {
    p_user_id: id,
    p_ctx: auth.session.ctx,
  });
  return res.ok ? adminJsonResponse(res.data) : res.response;
}
