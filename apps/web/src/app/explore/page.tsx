import type { Metadata } from "next";
import { getVerifiedUser } from "@/lib/supabase/server";
import { PublicNavbar } from "@/components/shell/PublicNavbar";
import { PublicExploreWorkspace } from "@/features/explore/PublicExploreWorkspace";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Public Repository Analysis · GitUni",
  description: "Analyze any public GitHub TypeScript / Next.js repository instantly without signing in.",
};

export default async function PublicExplorePage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly repo?: string }>;
}) {
  const [{ supabase, user }, sp] = await Promise.all([getVerifiedUser(), searchParams]);
  const isAuthenticated = Boolean(user);
  const isAdmin = isAuthenticated ? (await supabase.rpc("is_admin")).data === true : false;

  return (
    <div className="min-h-screen flex flex-col bg-app-canvas text-on-surface">
      <PublicNavbar isAuthenticated={isAuthenticated} isAdmin={isAdmin} />
      <main className="flex-1">
        <PublicExploreWorkspace initialRepoUrl={sp.repo?.trim() ?? ""} />
      </main>
    </div>
  );
}
