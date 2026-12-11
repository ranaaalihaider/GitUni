"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArrowUpRight, Lock, Settings } from "lucide-react";
import type { GitHubConnectionPublic } from "@gituni/contracts";
import { Badge } from "@/components/ui/Primitives";
import { GitHubConnectionCard } from "@/features/profile/GitHubConnectionCard";
import type { RepositoryWithLatestJob } from "./queries";
import { ImportRepositoryPanel } from "./ImportRepositoryPanel";
import { JobStatusBadge } from "./JobStatusBadge";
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

function RepositoryRow({ item, alertsEnabled, onOpenSettings, onToggleArchive }: { readonly item: RepositoryWithLatestJob; readonly alertsEnabled: boolean; readonly onOpenSettings: () => void; readonly onToggleArchive: (id: string, archive: boolean) => void }) {
  const { repository: r, latestJob, latestCommitMessage, qualityBadge } = item;
  const completedJobId = latestJob?.status === "completed" ? latestJob.id : null;
  const metaParts = [
    completedJobId ? "snapshot ready" : latestJob?.status ?? "not analyzed",
    r.default_branch,
    r.last_commit_sha ? r.last_commit_sha.slice(0, 7) : null,
    r.validation_status === "accepted" ? "Next.js + TS" : r.validation_code ?? "rejected",
  ].filter(Boolean);

  return (
    <div className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-surface-container/75 transition-colors">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/repositories/${r.id}`} className="font-mono text-sm font-semibold text-on-surface hover:text-primary truncate transition-colors">
            {r.full_name}
          </Link>
          {r.is_private ? <Badge tone="warning"><Lock className="w-3 h-3" aria-hidden="true" />Private</Badge> : null}
          {latestJob && latestJob.status !== "completed" ? <JobStatusBadge status={latestJob.status} stage={latestJob.stage} progress={latestJob.progress} /> : null}
        </div>
        {r.validation_status === "rejected" && r.validation_message ? (
          <p className="font-mono text-xs text-error mt-0.5">{r.validation_message}</p>
        ) : (
          <>
            <p className="font-mono text-xs text-on-surface-variant mt-0.5 truncate">{metaParts.join(" · ")}</p>
            {latestCommitMessage ? (
              <p className="text-xs text-on-surface-variant/90 mt-0.5 truncate" title={latestCommitMessage}>
                “{latestCommitMessage}”
              </p>
            ) : null}
          </>
        )}
      </div>
      <div className="shrink-0">
        {qualityBadge ? <QualityGradeBadge badge={qualityBadge} variant="meter" /> : <span className="font-mono text-xs text-on-surface-variant">—</span>}
      </div>
      <RowActions repoId={r.id} archived={Boolean(r.archived_at)} jobId={completedJobId} alertsEnabled={alertsEnabled} onOpenSettings={onOpenSettings} onToggleArchive={() => onToggleArchive(r.id, !r.archived_at)} />
    </div>
  );
}

export function RepositoriesWorkspace({ connection, items, initialImportUrl, showArchived }: RepositoriesWorkspaceProps) {
  const router = useRouter();
  const [settingsRepo, setSettingsRepo] = useState<{ readonly id: string; readonly fullName: string } | null>(null);
  const [alertsMap, setAlertsMap] = useState<Record<string, boolean>>({});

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
            <RepositoryRow key={item.repository.id} item={item} alertsEnabled={alertsMap[item.repository.id] ?? item.notificationsEnabled} onOpenSettings={() => setSettingsRepo({ id: item.repository.id, fullName: item.repository.full_name })} onToggleArchive={toggleArchive} />
          ))
        )}
      </section>
      {settingsRepo ? <RepoNotificationSettingsModal repositoryId={settingsRepo.id} repositoryFullName={settingsRepo.fullName} onClose={() => setSettingsRepo(null)} onSaved={(enabled) => setAlertsMap((prev) => ({ ...prev, [settingsRepo.id]: enabled }))} /> : null}
    </div>
  );
}
