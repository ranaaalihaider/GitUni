import type { AdminAuditItem, AdminPagedResult } from "@gituni/contracts";
import { requireAdminPage } from "@/lib/admin/guard";
import { AdminAuditWorkspace } from "@/features/admin/audit/AdminAuditWorkspace";

export const dynamic = "force-dynamic";

export default async function AdminAuditPage() {
  const session = await requireAdminPage();
  const { data } = await session.supabase.rpc("admin_list_audit", { p_page: 1, p_page_size: 25 });
  return <AdminAuditWorkspace initialPage={data as AdminPagedResult<AdminAuditItem>} />;
}
