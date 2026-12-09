"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Archive, BarChart3, BookOpen, FolderGit2, GitBranch, Lock, Network, Shapes } from "lucide-react";
import type { GitHubConnectionPublic } from "@gituni/contracts";
import { Button } from "@/components/ui/Button";
import { Badge, Card } from "@/components/ui/Primitives";
import { GitHubConnectionCard } from "@/features/profile/GitHubConnectionCard";
import type { RepositoryWithLatestJob } from "./queries";
import { ImportRepositoryPanel } from "./ImportRepositoryPanel";
import { JobStatusBadge } from "./JobStatusBadge";
import { QualityGradeBadge } from "@/features/quality/QualityGradeBadge";

export interface RepositoriesWorkspaceProps {
  readonly connection: GitHubConnectionPublic | null;
  readonly items: readonly RepositoryWithLatestJob[];
  readonly initialImportUrl?: string;
  readonly showArchived: boolean;
}

function AnalysisQuickLinks({ jobId }: { readonly jobId: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-2">
      <Link href={`/analyses/${jobId}/metrics`} className="inline-flex items-center gap-1.5 h-8 px-3 rounded bg-primary text-on-primary shadow-btn-primary font-label text-label-md hover:brightness-105 transition-all">
        <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />Metrics
      </Link>
      <Link href={`/analyses/${jobId}/findings`} className="inline-flex items-center gap-1.5 h-8 px-3 rounded bg-warning-container/80 text-on-warning-container border border-warning/25 font-label text-label-md hover:bg-warning-container transition-all">
        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />Findings
      </Link>
      <Link href={`/analyses/${jobId}/graph`} className="inline-flex items-center gap-1.5 h-8 px-3 rounded bg-secondary-container/85 text-on-secondary-container border border-secondary/25 font-label text-label-md hover:bg-secondary-container transition-all">
        <Network className="w-3.5 h-3.5" aria-hidden="true" />Graph
      </Link>
      <Link href={`/analyses/${jobId}/diagrams`} className="inline-flex items-center gap-1.5 h-8 px-3 rounded bg-surface-container-high text-on-surface border border-outline-variant shadow-sm font-label text-label-md hover:border-primary/60 transition-all">
        <Shapes className="w-3.5 h-3.5 text-primary" aria-hidden="true" />17 Diagrams
      </Link>
      <Link href={`/analyses/${jobId}/wiki`} className="inline-flex items-center gap-1.5 h-8 px-3 rounded border border-outline-variant bg-surface-container-lowest shadow-sm font-label text-label-md text-on-surface hover:bg-surface-container transition-all">
        <BookOpen className="w-3.5 h-3.5 text-secondary" aria-hidden="true" />Wiki &amp; ArchMap
      </Link>
    </div>
  );
}

function WorkspaceSummaryStrip({ items }: { readonly items: readonly RepositoryWithLatestJob[] }) {
  const readyItems = items.filter((i) => i.latestJob?.status === "completed");
  const latestReady = readyItems[0]?.latestJob ?? null;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
      <Card interactive className="p-6 flex flex-col justify-between gap-4">
        <div className="flex items-center justify-between">
          <span className="font-label text-label-md uppercase tracking-wider text-on-surface-variant">Imported Repos</span>
          <span className="w-10 h-10 rounded-md bg-primary text-on-primary flex items-center justify-center shadow-sm"><FolderGit2 className="w-5 h-5" aria-hidden="true" /></span>
        </div>
        <div><div className="font-headline text-display-lg text-primary tabular-nums">{items.length}</div><p className="text-body-sm text-on-surface-variant mt-0.5">Next.js + TypeScript verified</p></div>
      </Card>
      <Card interactive className="p-6 flex flex-col justify-between gap-4">
        <div className="flex items-center justify-between">
          <span className="font-label text-label-md uppercase tracking-wider text-on-surface-variant">Ready Snapshots</span>
          <span className="w-10 h-10 rounded-md bg-success text-on-success flex items-center justify-center shadow-sm"><BarChart3 className="w-5 h-5" aria-hidden="true" /></span>
        </div>
        <div><div className="font-headline text-display-lg text-success tabular-nums">{readyItems.length}</div><p className="text-body-sm text-on-surface-variant mt-0.5">Metrics, Graph &amp; Diagrams ready</p></div>
      </Card>
      <Link href={latestReady ? `/analyses/${latestReady.id}/graph` : "/repositories"} className="block h-full">
        <div className="h-full p-6 rounded-lg bg-secondary text-on-secondary shadow-card hover:shadow-card-hover hover:-translate-y-0.5 transition-all flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between"><span className="font-label text-label-md uppercase tracking-wider text-on-secondary">Interactive Explorer</span><span className="w-10 h-10 rounded-md bg-on-secondary text-secondary flex items-center justify-center"><Network className="w-5 h-5" aria-hidden="true" /></span></div>
          <div><div className="font-headline text-headline-md text-on-secondary">Dependency Graph</div><p className="text-body-md text-on-secondary/90 mt-0.5">{latestReady ? "Open latest graph & violations →" : "Analyze a repo to explore"}</p></div>
        </div>
      </Link>
      <Link href={latestReady ? `/analyses/${latestReady.id}/diagrams` : "/repositories"} className="block h-full">
        <div className="h-full p-6 rounded-lg bg-primary-container text-on-primary-container shadow-card hover:shadow-card-hover hover:-translate-y-0.5 transition-all flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between"><span className="font-label text-label-md uppercase tracking-wider text-on-primary-container">17 Views + Export</span><span className="w-10 h-10 rounded-md bg-on-primary-container text-primary-container flex items-center justify-center"><Shapes className="w-5 h-5" aria-hidden="true" /></span></div>
          <div><div className="font-headline text-headline-md text-on-primary-container">Architecture Diagrams</div><p className="text-body-md text-on-primary-container/90 mt-0.5">{latestReady ? "SVG, PNG, Mermaid & DOT →" : "Analyze a repo to generate"}</p></div>
        </div>
      </Link>
    </div>
  );
}

function RepositoryRow({
  item,
  onToggleArchive,
}: {
  readonly item: RepositoryWithLatestJob;
  readonly onToggleArchive: (id: string, archive: boolean) => void;
}) {
  const { repository: r, latestJob } = item;
  return (
    <Card interactive className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div className="space-y-1.5 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/repositories/${r.id}`} className="font-mono text-title-md text-secondary hover:underline truncate">
            {r.full_name}
          </Link>
          {r.is_private ? <Badge tone="warning"><Lock className="w-3 h-3" aria-hidden="true" />Private</Badge> : null}
          <Badge tone={r.validation_status === "accepted" ? "success" : "error"}>
            {r.validation_status === "accepted" ? "Next.js + TS Verified" : r.validation_code ?? "Rejected"}
          </Badge>
          {latestJob ? <JobStatusBadge status={latestJob.status} stage={latestJob.stage} progress={latestJob.progress} /> : null}
          {item.qualityBadge ? <QualityGradeBadge badge={item.qualityBadge} /> : null}
        </div>
        {r.validation_status === "rejected" && r.validation_message ? (
          <p className="text-body-sm text-error">{r.validation_message}</p>
        ) : (
          <p className="text-body-sm text-on-surface-variant flex items-center gap-1.5">
            <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="font-mono">{r.default_branch}</span>
            {r.last_commit_sha ? <> · Commit <span className="font-mono">{r.last_commit_sha.slice(0, 7)}</span></> : null}
          </p>
        )}
        {latestJob?.status === "completed" ? <AnalysisQuickLinks jobId={latestJob.id} /> : null}
      </div>
      <div className="flex items-center gap-2 shrink-0 self-start lg:self-center">
        <Link href={`/repositories/${r.id}`} className="h-9 px-3.5 inline-flex items-center rounded-lg border border-outline-variant bg-surface-container-lowest shadow-sm font-label text-label-md text-on-surface hover:bg-surface-container transition-colors">
          Manage &amp; Commits
        </Link>
        <Button size="sm" variant="ghost" aria-label={r.archived_at ? "Restore repository" : "Archive repository"} onClick={() => onToggleArchive(r.id, !r.archived_at)}>
          <Archive className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>
    </Card>
  );
}

export function RepositoriesWorkspace({
  connection,
  items,
  initialImportUrl,
  showArchived,
}: RepositoriesWorkspaceProps) {
  const router = useRouter();
  const isConnected = connection?.status === "active";

  async function toggleArchive(id: string, archived: boolean) {
    await fetch(`/api/repositories/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ archived }) });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-lg-mobile sm:text-headline-md text-on-surface">Architecture Workspace</h1>
          <p className="font-body text-body-md text-on-surface-variant mt-0.5">Import Next.js + TypeScript repositories and inspect metrics, dependency graphs, and 17 architecture diagrams.</p>
        </div>
        <Link href={showArchived ? "/repositories" : "/repositories?archived=1"} className="h-8 px-3 inline-flex items-center rounded-lg border border-outline-variant bg-surface-container-lowest shadow-sm font-label text-label-md text-secondary hover:bg-surface-container transition-colors">
          {showArchived ? "Hide archived" : "Show archived"}
        </Link>
      </div>
      <WorkspaceSummaryStrip items={items} />
      {isConnected ? <ImportRepositoryPanel initialUrl={initialImportUrl} /> : <GitHubConnectionCard connection={connection} nextPath="/repositories" />}
      <section className="space-y-3">
        <h2 className="font-title text-title-lg text-on-surface flex items-center gap-2">
          <FolderGit2 className="w-5 h-5 text-secondary" aria-hidden="true" />
          Imported repositories ({items.length})
        </h2>
        {items.length === 0 ? (
          <Card className="p-10 text-center text-body-md text-on-surface-variant">No repositories imported yet. Paste a GitHub URL above to start your first analysis.</Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
            {items.map((item) => <RepositoryRow key={item.repository.id} item={item} onToggleArchive={toggleArchive} />)}
          </div>
        )}
      </section>
    </div>
  );
}
