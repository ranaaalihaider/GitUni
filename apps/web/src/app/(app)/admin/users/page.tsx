import type { AdminPagedResult, AdminUserListItem, AdminUserStats } from "@gituni/contracts";
import { requireAdminPage } from "@/lib/admin/guard";
import { AdminUsersWorkspace } from "@/features/admin/users/AdminUsersWorkspace";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const session = await requireAdminPage();
  const [statsRes, listRes] = await Promise.all([
    session.supabase.rpc("admin_user_stats"),
    session.supabase.rpc("admin_list_users", { p_sort: "created_at", p_dir: "desc", p_page: 1, p_page_size: 25 }),
  ]);

  return (
    <AdminUsersWorkspace
      initialStats={statsRes.data as AdminUserStats}
      initialPage={listRes.data as AdminPagedResult<AdminUserListItem>}
      currentAdminId={session.userId}
    />
  );
}
