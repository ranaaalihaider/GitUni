import "server-only";
import type {
  AnalysisJobRecord,
  CommitComparisonRecord,
  QualityBadgeSummary,
  RepositoryRecord,
} from "@gituni/contracts";
import { getVerifiedUser } from "@/lib/supabase/server";
import { getQualityBadgesByJobIds } from "@/features/quality/service";
import { getCommitMessagesBatch, getCommitMessagesForRepo } from "@/lib/repositories/commit-messages";

export interface RepositoryWithLatestJob {
  readonly repository: RepositoryRecord;
  readonly latestJob: AnalysisJobRecord | null;
  readonly latestCommitMessage: string | null;
  readonly qualityBadge: QualityBadgeSummary | null;
  readonly notificationsEnabled: boolean;
}

export async function listUserRepositories(includeArchived = false): Promise<readonly RepositoryWithLatestJob[]> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return [];

  let query = supabase.from("repositories").select("*").order("updated_at", { ascending: false });
  if (!includeArchived) query = query.is("archived_at", null);
  const { data: repos } = await query;
  const list = (repos ?? []) as RepositoryRecord[];
  if (list.length === 0) return [];

  const [{ data: jobs }, { data: notifRows }] = await Promise.all([
    supabase.from("analysis_jobs").select("*").in("repository_id", list.map((r) => r.id)).order("created_at", { ascending: false }),
    supabase.from("repo_notification_settings").select("repository_id, enabled").in("repository_id", list.map((r) => r.id)).eq("enabled", true),
  ]);
  const enabledNotifRepoIds = new Set((notifRows ?? []).map((n) => String(n.repository_id)));
  const latestByRepo = new Map<string, AnalysisJobRecord>();
  for (const job of (jobs ?? []) as AnalysisJobRecord[]) {
    if (!latestByRepo.has(job.repository_id)) latestByRepo.set(job.repository_id, job);
  }
  const completedJobIds = [...latestByRepo.values()].filter((j) => j.status === "completed").map((j) => j.id);
  const targets = list.flatMap((r) => {
    const sha = latestByRepo.get(r.id)?.commit_sha ?? r.last_commit_sha ?? "";
    return sha ? [{ repositoryId: r.id, owner: r.owner_login, name: r.name, sha, branch: r.default_branch }] : [];
  });
  const [badgesByJob, commitMessages] = await Promise.all([getQualityBadgesByJobIds(completedJobIds), getCommitMessagesBatch(targets)]);

  return list.map((repository) => {
    const latestJob = latestByRepo.get(repository.id) ?? null;
    const activeSha = latestJob?.commit_sha ?? repository.last_commit_sha ?? "";
    return {
      repository,
      latestJob,
      latestCommitMessage: activeSha ? (commitMessages[`${repository.id}:${activeSha}`] ?? null) : null,
      qualityBadge: latestJob ? (badgesByJob[latestJob.id] ?? null) : null,
      notificationsEnabled: enabledNotifRepoIds.has(repository.id),
    };
  });
}

export async function getRepositoryDetail(repositoryId: string): Promise<{
  readonly repository: RepositoryRecord;
  readonly jobs: readonly AnalysisJobRecord[];
  readonly comparisons: readonly CommitComparisonRecord[];
  readonly qualityByJobId: Readonly<Record<string, QualityBadgeSummary>>;
  readonly commitMessagesBySha: Readonly<Record<string, string>>;
} | null> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return null;

  const { data: repo } = await supabase.from("repositories").select("*").eq("id", repositoryId).maybeSingle();
  if (!repo) return null;

  const [{ data: jobs }, { data: comparisons }] = await Promise.all([
    supabase.from("analysis_jobs").select("*").eq("repository_id", repositoryId).order("created_at", { ascending: false }).limit(30),
    supabase.from("commit_comparisons").select("*").eq("repository_id", repositoryId).order("created_at", { ascending: false }).limit(20),
  ]);
  const repoRecord = repo as RepositoryRecord;
  const jobList = (jobs ?? []) as AnalysisJobRecord[];
  const cmpList = (comparisons ?? []) as CommitComparisonRecord[];
  const completedIds = jobList.filter((j) => j.status === "completed").map((j) => j.id);
  const allShas = [...jobList.map((j) => j.commit_sha), ...cmpList.flatMap((c) => [c.base_commit_sha, c.head_commit_sha]), ...(repoRecord.last_commit_sha ? [repoRecord.last_commit_sha] : [])];
  const [qualityByJobId, commitMessagesBySha] = await Promise.all([
    getQualityBadgesByJobIds(completedIds),
    getCommitMessagesForRepo(repositoryId, allShas, { owner: repoRecord.owner_login, name: repoRecord.name, branch: repoRecord.default_branch }),
  ]);

  return { repository: repoRecord, jobs: jobList, comparisons: cmpList, qualityByJobId, commitMessagesBySha };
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
