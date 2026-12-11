import type { AdminEmailSettingsPublic } from "@gituni/contracts";
import { requireAdminPage } from "@/lib/admin/guard";
import { AdminEmailWorkspace } from "@/features/admin/email/AdminEmailWorkspace";

export const dynamic = "force-dynamic";

export default async function AdminEmailPage() {
  const session = await requireAdminPage();
  const { data } = await session.supabase.rpc("admin_get_email_settings");
  const initialSettings: AdminEmailSettingsPublic = (data as AdminEmailSettingsPublic | null) ?? {
    configured: false,
    enabled: false,
    provider: "gmail",
    sender_name: "GitUni Alerts",
    smtp_host: "smtp.gmail.com",
    smtp_port: 465,
    smtp_secure: true,
    smtp_user: "",
    has_password: false,
    password_hint: null,
    updated_at: null,
    last_tested_at: null,
    last_test_status: null,
    last_test_error: null,
    recent_deliveries: [],
  };

  return <AdminEmailWorkspace initialSettings={initialSettings} />;
}
