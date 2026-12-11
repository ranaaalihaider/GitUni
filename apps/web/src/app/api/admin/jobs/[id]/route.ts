import type { NextRequest } from "next/server";
import type { AdminJobDetail } from "@gituni/contracts";
import { adminUuidSchema } from "@/lib/admin/dto";
import { adminJsonResponse, requireAdminApi } from "@/lib/admin/guard";
import { applyAdminJobPayloadGuard } from "@/lib/admin/payload-guard";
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
      { code: "ADMIN_INVALID_FILTER", message: "Invalid job identifier.", requestId: auth.session.requestId },
      422,
    );
  }

  const res = await callAdminRpc<AdminJobDetail>(auth.session, "admin_get_job", {
    p_job_id: id,
    p_ctx: auth.session.ctx,
  });
  if (!res.ok) return res.response;

  const guarded = applyAdminJobPayloadGuard(res.data);
  if (guarded.guardTriggered) {
    void callAdminRpc(auth.session, "admin_record_guard_event", {
      p_job_id: id,
      p_rules_hit: guarded.rulesHit,
      p_ctx: auth.session.ctx,
    });
  }

  return adminJsonResponse(guarded.detail);
}
