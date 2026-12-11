import type { NextRequest } from "next/server";
import type { AdminSetAccountStatusResult } from "@gituni/contracts";
import { adminSetStatusBodySchema, adminUuidSchema } from "@/lib/admin/dto";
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

  const rawBody = await request.json().catch(() => null);
  const parsed = adminSetStatusBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return adminJsonResponse(
      {
        code: "ADMIN_REASON_REQUIRED",
        message: parsed.error.issues[0]?.message ?? "Invalid account status update request.",
        requestId: auth.session.requestId,
      },
      422,
    );
  }

  const res = await callAdminRpc<AdminSetAccountStatusResult>(auth.session, "admin_set_account_status", {
    p_target: id,
    p_new_status: parsed.data.status,
    p_reason_code: parsed.data.reasonCode,
    p_reason_text: parsed.data.reasonText,
    p_ctx: auth.session.ctx,
  });
  if (!res.ok) return res.response;

  const authSync = res.data.changed
    ? await syncSupabaseAuthBanStatus(id, res.data.current)
    : "skipped";

  return adminJsonResponse({ ...res.data, authSync });
}
