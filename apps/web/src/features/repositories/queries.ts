import "server-only";
import type {
  AnalysisJobRecord,
  CommitComparisonRecord,
  QualityBadgeSummary,
  RepositoryRecord,
} from "@gituni/contracts";
import { getVerifiedUser } from "@/lib/supabase/server";
import { getQualityBadgesByJobIds } from "@/features/quality/service";

export interface RepositoryWithLatestJob {
  readonly repository: RepositoryRecord;
  readonly latestJob: AnalysisJobRecord | null;
  readonly qualityBadge: QualityBadgeSummary | null;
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
  const completedJobIds = [...latestByRepo.values()]
    .filter((j) => j.status === "completed")
    .map((j) => j.id);
  const badgesByJob = await getQualityBadgesByJobIds(completedJobIds);

  return list.map((repository) => {
    const latestJob = latestByRepo.get(repository.id) ?? null;
    return {
      repository,
      latestJob,
      qualityBadge: latestJob ? (badgesByJob[latestJob.id] ?? null) : null,
    };
  });
}

export async function getRepositoryDetail(repositoryId: string): Promise<{
  readonly repository: RepositoryRecord;
  readonly jobs: readonly AnalysisJobRecord[];
  readonly comparisons: readonly CommitComparisonRecord[];
  readonly qualityByJobId: Readonly<Record<string, QualityBadgeSummary>>;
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

  const jobList = (jobs ?? []) as AnalysisJobRecord[];
  const completedIds = jobList.filter((j) => j.status === "completed").map((j) => j.id);
  const qualityByJobId = await getQualityBadgesByJobIds(completedIds);

  return {
    repository: repo as RepositoryRecord,
    jobs: jobList,
    comparisons: (comparisons ?? []) as CommitComparisonRecord[],
    qualityByJobId,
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
