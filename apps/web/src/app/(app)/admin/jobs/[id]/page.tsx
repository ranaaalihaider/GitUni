import { notFound } from "next/navigation";
import type { AdminJobDetail } from "@gituni/contracts";
import { adminUuidSchema } from "@/lib/admin/dto";
import { requireAdminPage } from "@/lib/admin/guard";
import { applyAdminJobPayloadGuard } from "@/lib/admin/payload-guard";
import { AdminJobDetailWorkspace } from "@/features/admin/jobs/AdminJobDetailWorkspace";

export const dynamic = "force-dynamic";

export default async function AdminJobDetailPage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const session = await requireAdminPage();
  const { id } = await params;
  if (!adminUuidSchema.safeParse(id).success) notFound();

  const { data, error } = await session.supabase.rpc("admin_get_job", {
    p_job_id: id,
    p_ctx: session.ctx,
  });
  if (error || !data) notFound();

  const guarded = applyAdminJobPayloadGuard(data as AdminJobDetail);
  if (guarded.guardTriggered) {
    void session.supabase.rpc("admin_record_guard_event", {
      p_job_id: id,
      p_rules_hit: guarded.rulesHit,
      p_ctx: session.ctx,
    });
  }

  return <AdminJobDetailWorkspace job={guarded.detail} />;
}
