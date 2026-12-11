import { redirect } from "next/navigation";
import { Code2, GraduationCap, Shield, ShieldCheck, User } from "lucide-react";
import { getAuthenticatedProfile, listUniversities } from "@/features/profile/queries";
import { getPublicGitHubConnection } from "@/lib/github/connection-store";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ProfileIdentityCard } from "@/features/profile/ProfileIdentityCard";
import { UniversityAffiliationCard } from "@/features/profile/UniversityAffiliationCard";
import { GitHubConnectionCard } from "@/features/profile/GitHubConnectionCard";
import { PrivacySettingsCard } from "@/features/profile/PrivacySettingsCard";
import { ProfileAvatarUploader } from "@/features/profile/ProfileAvatarUploader";

export interface ProfileSettingsPageProps {
  readonly searchParams: Promise<{
    readonly gh_connected?: string;
    readonly gh_error?: string;
  }>;
}

function getInitials(name: string | null, email: string): string {
  const src = (name?.trim() || email).split(/[\s@._-]+/).filter(Boolean);
  if (src.length >= 2) return `${src[0]![0]}${src[1]![0]}`.toUpperCase();
  return (src[0]?.slice(0, 2) ?? "GU").toUpperCase();
}

function IdentitySummaryCard(props: {
  readonly displayName: string;
  readonly username: string | null;
  readonly email: string;
  readonly avatarUrl: string | null;
  readonly isAdmin: boolean;
  readonly isStudent: boolean;
  readonly ghConnected: boolean;
}) {
  const initials = getInitials(props.displayName, props.email);
  return (
    <section className="rounded-lg border border-outline-variant bg-surface-container-lowest overflow-hidden shadow-card">
      <div className="bg-header p-5 text-on-header space-y-3.5">
        <ProfileAvatarUploader initialAvatarUrl={props.avatarUrl} initials={initials} displayName={props.displayName} />
        <div className="min-w-0">
          <h2 className="text-base font-bold text-on-header truncate">{props.displayName}</h2>
          {props.username ? <p className="font-mono text-xs text-on-header/75 truncate">@{props.username}</p> : null}
          <p className="font-mono text-[11px] text-on-header/60 truncate mt-0.5">{props.email}</p>
        </div>
      </div>
      <nav aria-label="Settings sections" className="p-2 flex flex-col gap-1 text-xs font-medium">
        <a href="#profile-info" className="px-3 py-2 rounded bg-surface-container text-on-surface font-semibold flex items-center justify-between">
          <span className="flex items-center gap-2"><User className="w-4 h-4 text-primary" aria-hidden="true" />Profile information</span>
          <span className="w-1.5 h-1.5 rounded-full bg-secondary" aria-hidden="true" />
        </a>
        {!props.isAdmin && props.isStudent ? (
          <a href="#university" className="px-3 py-2 rounded text-on-surface-variant hover:text-on-surface hover:bg-surface-container flex items-center gap-2 transition-colors">
            <GraduationCap className="w-4 h-4" aria-hidden="true" />University affiliation
          </a>
        ) : null}
        {!props.isAdmin ? (
          <>
            <a href="#github-access" className="px-3 py-2 rounded text-on-surface-variant hover:text-on-surface hover:bg-surface-container flex items-center justify-between transition-colors">
              <span className="flex items-center gap-2"><Code2 className="w-4 h-4" aria-hidden="true" />GitHub access</span>
              {props.ghConnected ? <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-success-container text-on-success-container font-semibold">Connected</span> : null}
            </a>
            <a href="#privacy" className="px-3 py-2 rounded text-on-surface-variant hover:text-on-surface hover:bg-surface-container flex items-center gap-2 transition-colors">
              <Shield className="w-4 h-4" aria-hidden="true" />Privacy &amp; leaderboards
            </a>
          </>
        ) : null}
      </nav>
    </section>
  );
}

function SettingsHeader({ isAdmin, category }: { readonly isAdmin: boolean; readonly category: string | null }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-outline-variant pb-5">
      <div>
        <h1 className="font-headline text-headline-lg-mobile sm:text-headline-lg text-on-surface tracking-tight">
          {isAdmin ? "Administrator Account Settings" : "Profile & Account Settings"}
        </h1>
        <p className="font-body text-body-md text-on-surface-variant mt-1">
          {isAdmin
            ? "Manage your administrator display identity and avatar. Operational platform controls live in the Admin Console."
            : "Manage your identity, self-declared academic affiliation, GitHub integration, and public visibility controls."}
        </p>
      </div>
      {isAdmin ? (
        <span className="inline-flex items-center gap-1.5 font-mono text-xs px-3 py-1.5 rounded bg-warning-container text-on-warning-container border border-warning/40 font-semibold">
          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
          System Admin · Dedicated Role
        </span>
      ) : category ? (
        <span className="font-mono text-xs px-3 py-1.5 rounded bg-secondary-container text-on-secondary-container border border-secondary/35 font-semibold capitalize">
          {category} · Fixed Category
        </span>
      ) : null}
    </div>
  );
}

export default async function ProfileSettingsPage({ searchParams }: ProfileSettingsPageProps) {
  const ctx = await getAuthenticatedProfile();
  if (!ctx) redirect("/login");
  const supabase = await createServerSupabaseClient();
  const [{ data: isAdminFlag }, params] = await Promise.all([supabase.rpc("is_admin"), searchParams]);
  const isAdmin = isAdminFlag === true;
  const [universities, connection] = isAdmin
    ? [[], null]
    : await Promise.all([listUniversities(), getPublicGitHubConnection(ctx.userId)]);
  const displayName = ctx.profile.display_name || ctx.profile.username || "GitUni User";

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <SettingsHeader isAdmin={isAdmin} category={ctx.profile.category} />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 flex flex-col gap-5 lg:sticky lg:top-16">
          <IdentitySummaryCard displayName={displayName} username={ctx.profile.username} email={ctx.email} avatarUrl={ctx.profile.avatar_url} isAdmin={isAdmin} isStudent={ctx.profile.category === "student"} ghConnected={connection?.status === "active"} />
          {!isAdmin ? (
            <GitHubConnectionCard connection={connection} nextPath="/settings/profile" statusMessage={params.gh_connected === "1" ? "GitHub account connected successfully." : undefined} errorMessage={params.gh_error} />
          ) : null}
        </div>
        <div className="lg:col-span-8 flex flex-col gap-5">
          <ProfileIdentityCard email={ctx.email} profile={ctx.profile} isAdmin={isAdmin} />
          {!isAdmin ? (
            <>
              <UniversityAffiliationCard profile={ctx.profile} universities={universities} />
              <PrivacySettingsCard profile={ctx.profile} />
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
