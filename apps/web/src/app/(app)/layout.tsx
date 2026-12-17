import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/shell/AppShell";
import { getAuthenticatedProfile } from "@/lib/profile/queries";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export interface AuthenticatedLayoutProps {
  readonly children: ReactNode;
}

export default async function AuthenticatedLayout({
  children,
}: AuthenticatedLayoutProps) {
  const supabase = await createServerSupabaseClient();
  // Fire all three lookups concurrently (previously 3 sequential round trips).
  const [ctx, { data: isAdminFlag }, { data: latestSnap }] = await Promise.all([
    getAuthenticatedProfile(),
    supabase.rpc("is_admin"),
    supabase
      .from("analysis_snapshots")
      .select("id")
      .order("completed_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (!ctx) redirect("/login");

  const isAdmin = isAdminFlag === true;

  if (!isAdmin && !ctx.profile.onboarding_completed) {
    redirect("/onboarding/category");
  }

  const latestSnapshotId: string | null =
    !isAdmin && latestSnap?.id ? String(latestSnap.id) : null;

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
