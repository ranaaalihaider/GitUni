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
  if (!ctx.profile.onboarding_completed) redirect("/onboarding/category");

  const supabase = await createServerSupabaseClient();
  const [{ data: latestSnap }, { data: isAdminFlag }] = await Promise.all([
    supabase
      .from("analysis_snapshots")
      .select("id")
      .order("completed_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.rpc("is_admin"),
  ]);

  return (
    <AppShell
      user={{
        displayName: ctx.profile.display_name || ctx.email,
        username: ctx.profile.username,
        category: ctx.profile.category,
        avatarUrl: ctx.profile.avatar_url,
      }}
      latestSnapshotId={latestSnap?.id ? String(latestSnap.id) : null}
      isAdmin={isAdminFlag === true}
    >
      {children}
    </AppShell>
  );
}
