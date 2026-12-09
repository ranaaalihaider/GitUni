import { redirect } from "next/navigation";
import { getAuthenticatedProfile, listUniversities } from "@/features/profile/queries";
import { getPublicGitHubConnection } from "@/lib/github/connection-store";
import { ProfileIdentityCard } from "@/features/profile/ProfileIdentityCard";
import { UniversityAffiliationCard } from "@/features/profile/UniversityAffiliationCard";
import { GitHubConnectionCard } from "@/features/profile/GitHubConnectionCard";
import { PrivacySettingsCard } from "@/features/profile/PrivacySettingsCard";

export interface ProfileSettingsPageProps {
  readonly searchParams: Promise<{
    readonly gh_connected?: string;
    readonly gh_error?: string;
  }>;
}

export default async function ProfileSettingsPage({ searchParams }: ProfileSettingsPageProps) {
  const ctx = await getAuthenticatedProfile();
  if (!ctx) redirect("/login");
  const [universities, connection, params] = await Promise.all([
    listUniversities(),
    getPublicGitHubConnection(ctx.userId),
    searchParams,
  ]);

  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="font-headline text-headline-lg-mobile md:text-headline-md text-on-surface">
          Profile &amp; Account Settings
        </h1>
        <p className="font-body text-body-md text-on-surface-variant">
          Manage your identity, self-declared academic affiliation, GitHub integration, and
          public visibility controls.
        </p>
      </div>
      <ProfileIdentityCard email={ctx.email} profile={ctx.profile} />
      <UniversityAffiliationCard profile={ctx.profile} universities={universities} />
      <GitHubConnectionCard
        connection={connection}
        nextPath="/settings/profile"
        statusMessage={params.gh_connected === "1" ? "GitHub account connected successfully." : undefined}
        errorMessage={params.gh_error}
      />
      <PrivacySettingsCard profile={ctx.profile} />
    </div>
  );
}
