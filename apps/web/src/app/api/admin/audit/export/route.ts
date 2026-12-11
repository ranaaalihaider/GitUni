import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_CONFIG, type AdminAuditItem } from "@gituni/contracts";
import { serializeAuditCsv } from "@/lib/admin/csv";
import { adminAuditListQuerySchema } from "@/lib/admin/dto";
import { ADMIN_NO_STORE_HEADERS, adminJsonResponse, requireAdminApi } from "@/lib/admin/guard";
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
  });
  if (!parsed.success) {
    return adminJsonResponse(
      { code: "ADMIN_INVALID_FILTER", message: "Invalid audit export filters.", requestId: auth.session.requestId },
      422,
    );
  }

  const q = parsed.data;
  const res = await callAdminRpc<{ readonly rows: readonly AdminAuditItem[]; readonly total: number; readonly truncated: boolean }>(
    auth.session,
    "admin_export_audit",
    {
      p_action: q.action ?? null,
      p_actor: q.actor ?? null,
      p_target_user: q.targetUser ?? null,
      p_from: q.from ?? null,
      p_to: q.to ?? null,
      p_limit: ADMIN_CONFIG.audit.csvMaxRows,
      p_ctx: auth.session.ctx,
    },
  );
  if (!res.ok) return res.response;

  const csv = serializeAuditCsv(res.data.rows ?? []);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return new NextResponse(csv, {
    status: 200,
    headers: {
      ...ADMIN_NO_STORE_HEADERS,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="gituni-audit-${stamp}.csv"`,
      ...(res.data.truncated ? { "X-Truncated": "true" } : {}),
    },
  });
}
