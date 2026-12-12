import { redirect } from "next/navigation";
import { getAuthenticatedProfile } from "@/features/profile/queries";
import { getPublicGitHubConnection } from "@/lib/github/connection-store";
import { listUserRepositories } from "@/features/repositories/queries";
import { RepositoriesWorkspace } from "@/features/repositories/RepositoriesWorkspace";

export const dynamic = "force-dynamic";

export interface RepositoriesPageProps {
  readonly searchParams: Promise<{
    readonly import?: string;
    readonly archived?: string;
  }>;
}

export default async function RepositoriesPage({ searchParams }: RepositoriesPageProps) {
  const ctx = await getAuthenticatedProfile();
  if (!ctx) redirect("/login");
  const params = await searchParams;
  const showArchived = params.archived === "1";

  const [connection, items] = await Promise.all([
    getPublicGitHubConnection(ctx.userId),
    listUserRepositories(showArchived),
  ]);

  return (
    <RepositoriesWorkspace
      connection={connection}
      items={items}
      initialImportUrl={params.import}
      showArchived={showArchived}
    />
  );
}
