import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/shell/AppShell";
import { getAuthenticatedProfile } from "@/features/profile/queries";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export interface AuthenticatedLayoutProps {
  readonly children: ReactNode;
}

export default async function AuthenticatedLayout({
  children,
}: AuthenticatedLayoutProps) {
  const ctx = await getAuthenticatedProfile();
  if (!ctx) redirect("/login");

  const supabase = await createServerSupabaseClient();
  const { data: isAdminFlag } = await supabase.rpc("is_admin");
  const isAdmin = isAdminFlag === true;

  if (!isAdmin && !ctx.profile.onboarding_completed) {
    redirect("/onboarding/category");
  }

  let latestSnapshotId: string | null = null;
  if (!isAdmin) {
    const { data: latestSnap } = await supabase
      .from("analysis_snapshots")
      .select("id")
      .order("completed_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    latestSnapshotId = latestSnap?.id ? String(latestSnap.id) : null;
  }

  return (
    <AppShell
      user={{
        displayName: ctx.profile.display_name || ctx.email,
        username: ctx.profile.username,
        category: ctx.profile.category,
        avatarUrl: ctx.profile.avatar_url,
      }}
      latestSnapshotId={latestSnapshotId}
      isAdmin={isAdmin}
    >
      {children}
    </AppShell>
  );
}
