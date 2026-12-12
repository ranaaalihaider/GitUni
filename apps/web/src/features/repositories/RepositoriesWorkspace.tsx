"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArrowUpRight, Lock, Settings } from "lucide-react";
import type { AnalysisJobRecord, AnalysisJobStatus, GitHubConnectionPublic, QualityBadgeSummary } from "@gituni/contracts";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { Badge } from "@/components/ui/Primitives";
import { GitHubConnectionCard } from "@/components/shared/GitHubConnectionCard";
import type { RepositoryWithLatestJob } from "@/lib/repositories/queries";
import { ImportRepositoryPanel } from "./ImportRepositoryPanel";
import { JobStatusBadge } from "@/components/shared/JobStatusBadge";
import { LiveJobProgressStrip } from "./LiveJobProgressStrip";
import { RepoNotificationSettingsModal } from "./RepoNotificationSettingsModal";
import { QualityGradeBadge } from "@/components/shared/QualityGradeBadge";

export interface RepositoriesWorkspaceProps {
  readonly connection: GitHubConnectionPublic | null;
  readonly items: readonly RepositoryWithLatestJob[];
  readonly initialImportUrl?: string;
  readonly showArchived: boolean;
}

function RowActions({ repoId, archived, jobId, alertsEnabled, onOpenSettings, onToggleArchive }: { readonly repoId: string; readonly archived: boolean; readonly jobId: string | null; readonly alertsEnabled: boolean; readonly onOpenSettings: () => void; readonly onToggleArchive: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 font-mono text-xs shrink-0">
      {jobId ? (
        <Link
          href={`/analyses/${jobId}/metrics`}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary text-on-primary font-semibold hover:brightness-105 shadow-btn-primary transition-all"
        >
          <span>Open Analysis</span>
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      ) : null}
      <Link
        href={`/repositories/${repoId}`}
        className={`px-3 py-1.5 rounded-lg font-semibold transition-all ${
          jobId
            ? "border border-outline-variant bg-surface text-on-surface hover:border-primary/60"
            : "bg-primary text-on-primary hover:brightness-105 shadow-btn-primary"
        }`}
      >
        Manage
      </Link>
      <button
        type="button"
        aria-label="Repository alert settings"
        title={alertsEnabled ? "Alert settings (active)" : "Repository alert & email settings"}
        onClick={onOpenSettings}
        className={`relative p-1.5 rounded-lg border transition-colors ${
          alertsEnabled
            ? "border-success/60 bg-success-container/40 text-on-success-container hover:border-success"
            : "border-outline-variant bg-surface text-on-surface-variant hover:text-on-surface hover:border-primary/50"
        }`}
      >
        <Settings className="w-3.5 h-3.5" aria-hidden="true" />
        {alertsEnabled ? <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-success" aria-hidden="true" /> : null}
      </button>
      <button type="button" aria-label={archived ? "Restore repository" : "Archive repository"} title={archived ? "Restore repository" : "Archive repository"} onClick={onToggleArchive} className="p-1.5 rounded-lg border border-outline-variant bg-surface text-on-surface-variant hover:text-on-surface hover:border-primary/50 transition-colors">
        <Archive className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

interface LiveJobOverride {
  readonly id: string;
  readonly status: AnalysisJobStatus;
  readonly stage: string;
  readonly progress: number;
  readonly qualityBadge?: QualityBadgeSummary | null;
  readonly badgeChecked?: boolean;
}

function pickEffectiveLiveJob(latestJob: RepositoryWithLatestJob["latestJob"], liveJob?: LiveJobOverride): LiveJobOverride | undefined {
  if (!liveJob) return undefined;
  if (latestJob && latestJob.id !== liveJob.id && (latestJob.status === "pending" || latestJob.status === "processing")) {
    return undefined;
  }
  return liveJob;
}

function collectPendingJobEntries(items: readonly RepositoryWithLatestJob[], liveByRepo: Record<string, LiveJobOverride>) {
  const out: Array<{ readonly repoId: string; readonly jobId: string }> = [];
  for (const item of items) {
    const live = pickEffectiveLiveJob(item.latestJob, liveByRepo[item.repository.id]);
    const status = live?.status ?? item.latestJob?.status;
    const jobId = live?.id ?? item.latestJob?.id;
    const needsBadge = status === "completed" && !live?.badgeChecked && !live?.qualityBadge && !item.qualityBadge;
    if (jobId && (status === "pending" || status === "processing" || needsBadge)) {
      out.push({ repoId: item.repository.id, jobId });
    }
  }
  return out;
}

function useRepoJobsRealtimeSubscription(
  repoIdsKey: string,
  setLiveByRepo: React.Dispatch<React.SetStateAction<Record<string, LiveJobOverride>>>,
  onFinishedRef: React.MutableRefObject<() => void>,
) {
  useEffect(() => {
    if (!repoIdsKey) return;
    const repoSet = new Set(repoIdsKey.split(","));
    const supabase = createBrowserSupabaseClient();
    const channel = supabase
      .channel("workspace-all-jobs")
      .on("postgres_changes", { event: "*", schema: "public", table: "analysis_jobs" }, (payload) => {
        if (payload.eventType === "DELETE") { onFinishedRef.current(); return; }
        const row = payload.new as AnalysisJobRecord | undefined;
        if (!row?.id || !repoSet.has(row.repository_id)) return;
        setLiveByRepo((prev) => ({
          ...prev,
          [row.repository_id]: {
            id: row.id,
            status: row.status,
            stage: row.stage,
            progress: row.progress,
            qualityBadge: prev[row.repository_id]?.id === row.id ? prev[row.repository_id]?.qualityBadge : undefined,
            badgeChecked: prev[row.repository_id]?.id === row.id ? prev[row.repository_id]?.badgeChecked : false,
          },
        }));
        if (row.status === "completed" || row.status === "failed") onFinishedRef.current();
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [repoIdsKey, setLiveByRepo, onFinishedRef]);
}

async function fetchJobOverrides(pairs: readonly { readonly repoId: string; readonly jobId: string }[]) {
  let finishedAny = false;
  const updates: Record<string, LiveJobOverride> = {};
  await Promise.all(
    pairs.map(async ({ repoId, jobId }) => {
      const res = await fetch(`/api/analyses/${jobId}`, { cache: "no-store" }).catch(() => null);
      if (!res?.ok) return;
      const row = (await res.json().catch(() => null)) as LiveJobOverride | null;
      if (!row) return;
      updates[repoId] = {
        id: jobId,
        status: row.status,
        stage: row.stage,
        progress: row.progress,
        qualityBadge: row.qualityBadge ?? null,
        badgeChecked: row.status === "completed",
      };
      if (row.status === "completed" || row.status === "failed") finishedAny = true;
    }),
  );
  return { updates, finishedAny };
}

function useActiveJobsPolling(items: readonly RepositoryWithLatestJob[], onAnyFinished: () => void) {
  const [liveByRepo, setLiveByRepo] = useState<Record<string, LiveJobOverride>>({});
  const onFinishedRef = useRef(onAnyFinished);
  onFinishedRef.current = onAnyFinished;

  const repoIdsKey = useMemo(() => items.map((i) => i.repository.id).join(","), [items]);
  const activeKey = useMemo(
    () => collectPendingJobEntries(items, liveByRepo).map((e) => `${e.repoId}:${e.jobId}`).join(","),
    [items, liveByRepo],
  );

  useRepoJobsRealtimeSubscription(repoIdsKey, setLiveByRepo, onFinishedRef);

  useEffect(() => {
    if (!activeKey) return;
    let cancelled = false;
    const pairs = activeKey.split(",").map((s) => { const [repoId, jobId] = s.split(":"); return { repoId: repoId!, jobId: jobId! }; });
    const poll = async () => {
      const { updates, finishedAny } = await fetchJobOverrides(pairs);
      if (cancelled) return;
      setLiveByRepo((prev) => ({ ...prev, ...updates }));
      if (finishedAny) onFinishedRef.current();
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 1500);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [activeKey]);

  return liveByRepo;
}

function RepoRowSubtitle({ item, activeStatus, completedJobId }: { readonly item: RepositoryWithLatestJob; readonly activeStatus: AnalysisJobStatus | null; readonly completedJobId: string | null }) {
  const { repository: r, latestCommitMessage } = item;
  if (r.validation_status === "rejected" && r.validation_message) {
    return <p className="font-mono text-xs text-error mt-0.5">{r.validation_message}</p>;
  }
  const metaParts = [
    completedJobId ? "snapshot ready" : activeStatus ?? "not analyzed",
    r.default_branch,
    r.last_commit_sha ? r.last_commit_sha.slice(0, 7) : null,
    r.validation_status === "accepted" ? "Next.js + TS" : r.validation_code ?? "rejected",
  ].filter(Boolean);
  return (
    <>
      <p className="font-mono text-xs text-on-surface-variant mt-0.5 truncate">{metaParts.join(" · ")}</p>
      {latestCommitMessage ? <p className="text-xs text-on-surface-variant/90 mt-0.5 truncate" title={latestCommitMessage}>“{latestCommitMessage}”</p> : null}
    </>
  );
}

function resolveRowJobState(latestJob: RepositoryWithLatestJob["latestJob"], liveJob?: LiveJobOverride) {
  const jobId = liveJob?.id ?? latestJob?.id ?? null;
  const status = liveJob?.status ?? latestJob?.status ?? null;
  const stage = liveJob?.stage ?? latestJob?.stage ?? "queued";
  const progress = liveJob?.progress ?? latestJob?.progress ?? 0;
  const completedJobId = status === "completed" ? jobId : null;
  const isRunning = status === "pending" || status === "processing";
  return { status, stage, progress, completedJobId, isRunning };
}

function RepositoryRow({ item, liveJob, alertsEnabled, onOpenSettings, onToggleArchive }: { readonly item: RepositoryWithLatestJob; readonly liveJob?: LiveJobOverride; readonly alertsEnabled: boolean; readonly onOpenSettings: () => void; readonly onToggleArchive: (id: string, archive: boolean) => void }) {
  const { repository: r, latestJob, qualityBadge } = item;
  const activeLive = pickEffectiveLiveJob(latestJob, liveJob);
  const job = resolveRowJobState(latestJob, activeLive);
  const effectiveBadge = activeLive?.qualityBadge ?? qualityBadge;

  return (
    <div className={`px-5 py-4 transition-colors ${job.isRunning ? "bg-primary/[0.02]" : "hover:bg-surface-container/75"}`}>
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/repositories/${r.id}`} className="font-mono text-sm font-semibold text-on-surface hover:text-primary truncate transition-colors">{r.full_name}</Link>
            {r.is_private ? <Badge tone="warning"><Lock className="w-3 h-3" aria-hidden="true" />Private</Badge> : null}
            {job.status && job.status !== "completed" ? <JobStatusBadge status={job.status} stage={job.stage} progress={job.progress} /> : null}
          </div>
          <RepoRowSubtitle item={item} activeStatus={job.status} completedJobId={job.completedJobId} />
        </div>
        <div className="shrink-0">
          {effectiveBadge ? <QualityGradeBadge badge={effectiveBadge} variant="meter" /> : <span className="font-mono text-xs text-on-surface-variant">—</span>}
        </div>
        <RowActions repoId={r.id} archived={Boolean(r.archived_at)} jobId={job.completedJobId} alertsEnabled={alertsEnabled} onOpenSettings={onOpenSettings} onToggleArchive={() => onToggleArchive(r.id, !r.archived_at)} />
      </div>
      {job.isRunning && job.status ? <LiveJobProgressStrip status={job.status} stage={job.stage} progress={job.progress} /> : null}
    </div>
  );
}

export function RepositoriesWorkspace({ connection, items, initialImportUrl, showArchived }: RepositoriesWorkspaceProps) {
  const router = useRouter();
  const [settingsRepo, setSettingsRepo] = useState<{ readonly id: string; readonly fullName: string } | null>(null);
  const [alertsMap, setAlertsMap] = useState<Record<string, boolean>>({});
  const liveJobs = useActiveJobsPolling(items, () => router.refresh());

  async function toggleArchive(id: string, archived: boolean) {
    await fetch(`/api/repositories/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ archived }) });
    router.refresh();
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-headline text-display-lg-mobile sm:text-display-lg text-on-surface tracking-tight">Repositories</h1>
          <p className="font-mono text-xs text-on-surface-variant mt-1">static analysis · dependency graphs · 17 architecture diagrams · quality scorecards</p>
        </div>
        <Link href={showArchived ? "/repositories" : "/repositories?archived=1"} className="px-3 py-1.5 rounded border border-outline-variant bg-surface-container-lowest font-mono text-xs text-on-surface hover:bg-surface-container transition-colors">
          {showArchived ? "Hide archived" : "Show archived"}
        </Link>
      </div>
      {connection?.status === "active" ? <ImportRepositoryPanel initialUrl={initialImportUrl} /> : <GitHubConnectionCard connection={connection} nextPath="/repositories" />}
      <section className="border border-outline-variant rounded-md overflow-hidden divide-y divide-outline-variant bg-surface-container-lowest shadow-card">
        <div className="px-5 py-2.5 bg-header text-on-header flex items-center justify-between font-mono text-[11px] uppercase tracking-wider">
          <span>IMPORTED ({items.length})</span>
          <span className="hidden sm:inline">QUALITY · BRANCH · ACTIONS</span>
        </div>
        {items.length === 0 ? (
          <div className="p-10 text-center font-mono text-xs text-on-surface-variant">No repositories imported yet. Paste a GitHub URL in the command bar above to start.</div>
        ) : (
          items.map((item) => (
            <RepositoryRow key={item.repository.id} item={item} liveJob={liveJobs[item.repository.id]} alertsEnabled={alertsMap[item.repository.id] ?? item.notificationsEnabled} onOpenSettings={() => setSettingsRepo({ id: item.repository.id, fullName: item.repository.full_name })} onToggleArchive={toggleArchive} />
          ))
        )}
      </section>
      {settingsRepo ? <RepoNotificationSettingsModal repositoryId={settingsRepo.id} repositoryFullName={settingsRepo.fullName} onClose={() => setSettingsRepo(null)} onSaved={(enabled) => setAlertsMap((prev) => ({ ...prev, [settingsRepo.id]: enabled }))} /> : null}
    </div>
  );
}
