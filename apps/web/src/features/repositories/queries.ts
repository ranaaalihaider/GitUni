import "server-only";
import type {
  AnalysisJobRecord,
  CommitComparisonRecord,
  RepositoryRecord,
} from "@gituni/contracts";
import { getVerifiedUser } from "@/lib/supabase/server";

export interface RepositoryWithLatestJob {
  readonly repository: RepositoryRecord;
  readonly latestJob: AnalysisJobRecord | null;
}

export async function listUserRepositories(
  includeArchived = false
): Promise<readonly RepositoryWithLatestJob[]> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return [];

  let query = supabase
    .from("repositories")
    .select("*")
    .order("updated_at", { ascending: false });

  if (!includeArchived) {
    query = query.is("archived_at", null);
  }
  const { data: repos } = await query;
  const list = (repos ?? []) as RepositoryRecord[];
  if (list.length === 0) return [];

  const { data: jobs } = await supabase
    .from("analysis_jobs")
    .select("*")
    .in(
      "repository_id",
      list.map((r) => r.id)
    )
    .order("created_at", { ascending: false });

  const latestByRepo = new Map<string, AnalysisJobRecord>();
  for (const job of (jobs ?? []) as AnalysisJobRecord[]) {
    if (!latestByRepo.has(job.repository_id)) {
      latestByRepo.set(job.repository_id, job);
    }
  }
  return list.map((repository) => ({
    repository,
    latestJob: latestByRepo.get(repository.id) ?? null,
  }));
}

export async function getRepositoryDetail(repositoryId: string): Promise<{
  readonly repository: RepositoryRecord;
  readonly jobs: readonly AnalysisJobRecord[];
  readonly comparisons: readonly CommitComparisonRecord[];
} | null> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return null;

  const { data: repo } = await supabase
    .from("repositories")
    .select("*")
    .eq("id", repositoryId)
    .maybeSingle();

  if (!repo) return null;

  const [{ data: jobs }, { data: comparisons }] = await Promise.all([
    supabase
      .from("analysis_jobs")
      .select("*")
      .eq("repository_id", repositoryId)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("commit_comparisons")
      .select("*")
      .eq("repository_id", repositoryId)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  return {
    repository: repo as RepositoryRecord,
    jobs: (jobs ?? []) as AnalysisJobRecord[],
    comparisons: (comparisons ?? []) as CommitComparisonRecord[],
  };
}

export async function listUserComparisons(): Promise<readonly CommitComparisonRecord[]> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return [];
  const { data } = await supabase
    .from("commit_comparisons")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(30);
  return (data ?? []) as CommitComparisonRecord[];
}
