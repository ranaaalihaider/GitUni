"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArrowUpRight, Lock, Settings } from "lucide-react";
import type { AnalysisJobStatus, GitHubConnectionPublic } from "@gituni/contracts";
import { Badge } from "@/components/ui/Primitives";
import { GitHubConnectionCard } from "@/features/profile/GitHubConnectionCard";
import type { RepositoryWithLatestJob } from "./queries";
import { ImportRepositoryPanel } from "./ImportRepositoryPanel";
import { JobStatusBadge } from "./JobStatusBadge";
import { LiveJobProgressStrip } from "./LiveJobProgressStrip";
import { RepoNotificationSettingsModal } from "./RepoNotificationSettingsModal";
import { QualityGradeBadge } from "@/features/quality/QualityGradeBadge";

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
  readonly status: AnalysisJobStatus;
  readonly stage: string;
  readonly progress: number;
}

function useActiveJobsPolling(items: readonly RepositoryWithLatestJob[], onAnyFinished: () => void) {
  const [liveMap, setLiveMap] = useState<Record<string, LiveJobOverride>>({});
  const activeJobIds = useMemo(
    () =>
      items
        .map((i) => i.latestJob)
        .filter((j): j is NonNullable<typeof j> => Boolean(j && (j.status === "pending" || j.status === "processing")))
        .map((j) => j.id),
    [items],
  );
  const key = activeJobIds.join(",");

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const ids = key.split(",");
    const poll = async () => {
      let finishedAny = false;
      const updates: Record<string, LiveJobOverride> = {};
      await Promise.all(
        ids.map(async (jobId) => {
          const res = await fetch(`/api/analyses/${jobId}`, { cache: "no-store" }).catch(() => null);
          if (!res?.ok) return;
          const row = (await res.json().catch(() => null)) as LiveJobOverride | null;
          if (!row) return;
          updates[jobId] = { status: row.status, stage: row.stage, progress: row.progress };
          if (row.status === "completed" || row.status === "failed") finishedAny = true;
        }),
      );
      if (cancelled) return;
      setLiveMap((prev) => ({ ...prev, ...updates }));
      if (finishedAny) onAnyFinished();
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 2000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [key, onAnyFinished]);

  return liveMap;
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
  const status = liveJob?.status ?? latestJob?.status ?? null;
  const stage = liveJob?.stage ?? latestJob?.stage ?? "queued";
  const progress = liveJob?.progress ?? latestJob?.progress ?? 0;
  const completedJobId = status === "completed" && latestJob ? latestJob.id : null;
  const isRunning = status === "pending" || status === "processing";
  return { status, stage, progress, completedJobId, isRunning };
}

function RepositoryRow({ item, liveJob, alertsEnabled, onOpenSettings, onToggleArchive }: { readonly item: RepositoryWithLatestJob; readonly liveJob?: LiveJobOverride; readonly alertsEnabled: boolean; readonly onOpenSettings: () => void; readonly onToggleArchive: (id: string, archive: boolean) => void }) {
  const { repository: r, latestJob, qualityBadge } = item;
  const job = resolveRowJobState(latestJob, liveJob);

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
          {qualityBadge ? <QualityGradeBadge badge={qualityBadge} variant="meter" /> : <span className="font-mono text-xs text-on-surface-variant">—</span>}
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
            <RepositoryRow key={item.repository.id} item={item} liveJob={item.latestJob ? liveJobs[item.latestJob.id] : undefined} alertsEnabled={alertsMap[item.repository.id] ?? item.notificationsEnabled} onOpenSettings={() => setSettingsRepo({ id: item.repository.id, fullName: item.repository.full_name })} onToggleArchive={toggleArchive} />
          ))
        )}
      </section>
      {settingsRepo ? <RepoNotificationSettingsModal repositoryId={settingsRepo.id} repositoryFullName={settingsRepo.fullName} onClose={() => setSettingsRepo(null)} onSaved={(enabled) => setAlertsMap((prev) => ({ ...prev, [settingsRepo.id]: enabled }))} /> : null}
    </div>
  );
}
