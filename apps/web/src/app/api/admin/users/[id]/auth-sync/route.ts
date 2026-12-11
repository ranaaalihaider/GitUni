import type { NextRequest } from "next/server";
import type { AdminUserDetail } from "@gituni/contracts";
import { adminUuidSchema } from "@/lib/admin/dto";
import { adminJsonResponse, requireAdminApi } from "@/lib/admin/guard";
import { callAdminRpc } from "@/lib/admin/rpc";
import { syncSupabaseAuthBanStatus } from "@/lib/supabase/auth-ban";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const auth = await requireAdminApi(request, "mutation");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!adminUuidSchema.safeParse(id).success) {
    return adminJsonResponse(
      { code: "ADMIN_INVALID_FILTER", message: "Invalid user identifier.", requestId: auth.session.requestId },
      422,
    );
  }

  const userRes = await callAdminRpc<AdminUserDetail>(auth.session, "admin_get_user", { p_user_id: id });
  if (!userRes.ok) return userRes.response;

  const outcome = await syncSupabaseAuthBanStatus(id, userRes.data.account_status);
  await callAdminRpc(auth.session, "admin_record_auth_sync_retry", {
    p_target: id,
    p_outcome: outcome,
    p_ctx: auth.session.ctx,
  });

  return adminJsonResponse({ accountStatus: userRes.data.account_status, authSync: outcome });
}
