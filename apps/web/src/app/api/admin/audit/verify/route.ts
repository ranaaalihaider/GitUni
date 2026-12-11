import type { NextRequest } from "next/server";
import type { AdminAuditVerifyResult } from "@gituni/contracts";
import { adminJsonResponse, requireAdminApi } from "@/lib/admin/guard";
import { callAdminRpc } from "@/lib/admin/rpc";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi(request, "api");
  if (!auth.ok) return auth.response;

  const res = await callAdminRpc<AdminAuditVerifyResult>(auth.session, "admin_verify_audit_chain");
  return res.ok ? adminJsonResponse(res.data) : res.response;
}
