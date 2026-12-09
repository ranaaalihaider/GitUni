import { notFound } from "next/navigation";
import { getVerifiedUser } from "@/lib/supabase/server";
import { PublicNavbar } from "@/components/shell/PublicNavbar";
import { getPublicProfileByUsername } from "@/features/profile/queries";
import { PublicProfileView } from "@/features/profile/PublicProfileView";

export interface PublicProfilePageProps {
  readonly params: Promise<{ readonly username: string }>;
}

export default async function PublicProfilePage({ params }: PublicProfilePageProps) {
  const { username } = await params;
  const profile = await getPublicProfileByUsername(username);
  if (!profile) {
    notFound();
  }
  const { user } = await getVerifiedUser();

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <PublicNavbar isAuthenticated={Boolean(user)} />
      <main className="flex-1 px-4 sm:px-6 py-10">
        <PublicProfileView profile={profile} />
      </main>
    </div>
  );
}
