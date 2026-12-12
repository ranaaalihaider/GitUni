"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, BarChart3, GitBranch, GitCompare, Network, Play, RefreshCw, Settings, Shapes, Trash2 } from "lucide-react";
import type {
  AnalysisJobRecord,
  BranchSummary,
  CommitComparisonRecord,
  CommitSummary,
  QualityBadgeSummary,
  RepositoryRecord,
} from "@gituni/contracts";
import { Button } from "@/components/ui/Button";
import { Alert, Badge, Card } from "@/components/ui/Primitives";
import { QualityGradeBadge } from "@/components/shared/QualityGradeBadge";
import { DeleteCommitAnalysisButton } from "@/components/shared/DeleteCommitAnalysisButton";
import { JobStatusBadge } from "@/components/shared/JobStatusBadge";
import { LiveJobProgressStrip } from "./LiveJobProgressStrip";
import { RepoNotificationSettingsModal } from "./RepoNotificationSettingsModal";
import { useRealtimeRepositoryJobs } from "./useJobRealtime";

export interface RepositoryDetailWorkspaceProps {
  readonly repository: RepositoryRecord;
  readonly initialJobs: readonly AnalysisJobRecord[];
  readonly comparisons: readonly CommitComparisonRecord[];
  readonly qualityByJobId?: Readonly<Record<string, QualityBadgeSummary>>;
  readonly commitMessagesBySha?: Readonly<Record<string, string>>;
}

function BranchCommitCard(props: {
  readonly branches: readonly BranchSummary[];
  readonly branch: string;
  readonly commits: readonly CommitSummary[];
  readonly selectedSha: string;
  readonly busy: boolean;
  readonly onLoad: (b: string) => void;
  readonly onBranchChange: (b: string) => void;
  readonly onShaChange: (sha: string) => void;
  readonly onAnalyze: () => void;
}) {
  return (
    <Card className="p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-title text-title-lg text-on-surface flex items-center gap-2">
          <GitBranch className="w-5 h-5 text-on-surface-variant" aria-hidden="true" />
          Branch, commit &amp; reanalysis
        </h2>
        <Button variant="outline" size="sm" loading={props.busy} onClick={() => props.onLoad(props.branch)}>
          <RefreshCw className="w-4 h-4" aria-hidden="true" />Load branches &amp; commits
        </Button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <select aria-label="Branch" value={props.branch} onChange={(e) => { props.onBranchChange(e.target.value); props.onLoad(e.target.value); }} className="h-10 px-3 rounded bg-surface border border-outline-variant font-mono text-mono-sm">
          {props.branches.length === 0 ? <option value={props.branch}>{props.branch}</option> : props.branches.map((b) => <option key={b.name} value={b.name}>{b.name}</option>)}
        </select>
        <select aria-label="Commit" value={props.selectedSha} onChange={(e) => props.onShaChange(e.target.value)} className="h-10 px-3 rounded bg-surface border border-outline-variant font-mono text-mono-sm">
          {props.commits.length === 0 ? <option value={props.selectedSha}>{props.selectedSha ? `${props.selectedSha.slice(0, 7)} (pinned)` : "Latest commit"}</option> : props.commits.map((c) => <option key={c.sha} value={c.sha}>{c.sha.slice(0, 7)} — {c.messageFirstLine.slice(0, 48)}</option>)}
        </select>
      </div>
      <Button variant="primary" loading={props.busy} onClick={props.onAnalyze}>
        <Play className="w-4 h-4" aria-hidden="true" />Reanalyze selected commit
      </Button>
    </Card>
  );
}

function JobQuickLinks({ jobId }: { readonly jobId: string }) {
  return (
    <>
      <Link href={`/analyses/${jobId}/metrics`} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-label-md bg-primary text-on-primary shadow-btn-primary hover:bg-primary-container transition-colors"><BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />Metrics</Link>
      <Link href={`/analyses/${jobId}/findings`} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-label-md bg-warning-container/80 text-on-warning-container border border-warning/25 hover:bg-warning-container transition-colors"><AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />Findings</Link>
      <Link href={`/analyses/${jobId}/graph`} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-label-md bg-secondary-container/85 text-on-secondary-container border border-secondary/25 hover:bg-secondary-container transition-colors"><Network className="w-3.5 h-3.5" aria-hidden="true" />Graph</Link>
      <Link href={`/analyses/${jobId}/diagrams`} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-label-md bg-inverse-surface text-inverse-on-surface hover:bg-[#2c323a] transition-colors"><Shapes className="w-3.5 h-3.5 text-[#58A6FF]" aria-hidden="true" />Diagrams</Link>
    </>
  );
}

function JobHistoryCard({ jobs, qualityByJobId, commitMessagesBySha, onRetry }: { readonly jobs: readonly AnalysisJobRecord[]; readonly qualityByJobId?: Readonly<Record<string, QualityBadgeSummary>>; readonly commitMessagesBySha?: Readonly<Record<string, string>>; readonly onRetry: (id: string) => void }) {
  return (
    <Card className="p-6 space-y-4">
      <h2 className="font-title text-title-lg text-on-surface">Analysis history ({jobs.length})</h2>
      {jobs.length === 0 ? (
        <p className="text-body-md text-on-surface-variant">No analysis jobs queued yet.</p>
      ) : (
        <ul className="divide-y divide-outline-variant">
          {jobs.map((j) => {
            const msg = commitMessagesBySha?.[j.commit_sha];
            return (
              <li key={j.id} className="py-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <JobStatusBadge status={j.status} stage={j.stage} progress={j.progress} />
                      {qualityByJobId?.[j.id] ? <QualityGradeBadge badge={qualityByJobId[j.id]!} /> : null}
                      <span className="font-mono text-mono-sm text-on-surface">{j.branch} @ {j.commit_sha.slice(0, 7)}</span>
                      <Badge tone="neutral">{j.trigger}</Badge>
                    </div>
                    {msg ? <p className="text-xs text-on-surface-variant truncate max-w-2xl" title={msg}>{msg}</p> : null}
                    {j.failure_message ? <p className="text-body-sm text-error">{j.failure_message}</p> : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {j.status === "completed" ? <JobQuickLinks jobId={j.id} /> : null}
                    {j.status === "failed" && j.is_retriable ? <Button size="sm" variant="outline" onClick={() => onRetry(j.id)}>Retry</Button> : null}
                    <DeleteCommitAnalysisButton analysisId={j.id} commitSha={j.commit_sha} variant="icon" />
                  </div>
                </div>
                {j.status === "pending" || j.status === "processing" ? <LiveJobProgressStrip status={j.status} stage={j.stage} progress={j.progress} /> : null}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function TwoCommitCompareCard(props: {
  readonly commits: readonly CommitSummary[];
  readonly baseSha: string;
  readonly headSha: string;
  readonly onBaseChange: (sha: string) => void;
  readonly onHeadChange: (sha: string) => void;
  readonly onCompare: () => void;
  readonly loading: boolean;
}) {
  return (
    <Card className="p-6 space-y-4">
      <div className="flex items-center gap-2">
        <GitCompare className="w-5 h-5 text-secondary" aria-hidden="true" />
        <h2 className="font-title text-title-lg text-on-surface">Compare two commits</h2>
      </div>
      {props.commits.length < 2 ? (
        <p className="text-body-sm text-on-surface-variant">Load commits above (at least 2 commits required) to select a base and head commit pair.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <select aria-label="Base commit" value={props.baseSha} onChange={(e) => props.onBaseChange(e.target.value)} className="h-10 px-3 rounded bg-surface border border-outline-variant font-mono text-mono-sm">
            {props.commits.map((c) => <option key={c.sha} value={c.sha}>Base: {c.sha.slice(0, 7)} — {c.messageFirstLine.slice(0, 45)}</option>)}
          </select>
          <select aria-label="Head commit" value={props.headSha} onChange={(e) => props.onHeadChange(e.target.value)} className="h-10 px-3 rounded bg-surface border border-outline-variant font-mono text-mono-sm">
            {props.commits.map((c) => <option key={c.sha} value={c.sha}>Head: {c.sha.slice(0, 7)} — {c.messageFirstLine.slice(0, 45)}</option>)}
          </select>
        </div>
      )}
      <Button variant="outline" size="sm" loading={props.loading} disabled={props.commits.length < 2 || props.baseSha === props.headSha} onClick={props.onCompare}>
        Queue two-commit comparison
      </Button>
    </Card>
  );
}

async function postJsonAction(url: string, body: Record<string, unknown>, okText: string, failText: string) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as { message?: string };
  return { ok: res.ok, tone: (res.ok ? "success" : "error") as "success" | "error", text: res.ok ? okText : (data.message ?? failText) };
}

function useRepositoryActions(repository: RepositoryRecord) {
  const router = useRouter();
  const [branches, setBranches] = useState<readonly BranchSummary[]>([]);
  const [branch, setBranch] = useState(repository.default_branch);
  const [commits, setCommits] = useState<readonly CommitSummary[]>([]);
  const [selectedSha, setSelectedSha] = useState(repository.last_commit_sha ?? "");
  const [baseSha, setBaseSha] = useState("");
  const [headSha, setHeadSha] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ readonly tone: "success" | "error"; readonly text: string } | null>(null);

  async function loadBranchesAndCommits(targetBranch: string) {
    setBusy(true);
    setFeedback(null);
    const [bRes, cRes] = await Promise.all([
      fetch(`/api/repositories/${repository.id}/branches`),
      fetch(`/api/repositories/${repository.id}/commits?branch=${encodeURIComponent(targetBranch)}`),
    ]);
    const bBody = (await bRes.json().catch(() => ({}))) as { branches?: BranchSummary[]; message?: string };
    const cBody = (await cRes.json().catch(() => ({}))) as { commits?: CommitSummary[]; message?: string };
    setBusy(false);
    if (!bRes.ok || !cRes.ok) { setFeedback({ tone: "error", text: bBody.message ?? cBody.message ?? "Could not fetch GitHub metadata." }); return; }
    const list = cBody.commits ?? [];
    setBranches(bBody.branches ?? []);
    setCommits(list);
    if (list[0]) { setSelectedSha(list[0].sha); setHeadSha(list[0].sha); }
    if (list[1]) setBaseSha(list[1].sha);
  }

  async function runAnalysis() {
    setBusy(true);
    setFeedback(await postJsonAction(`/api/repositories/${repository.id}/analyses`, { branch, commitSha: selectedSha || undefined, trigger: "reanalysis" }, "New analysis job queued. Prior snapshots preserved.", "Could not queue analysis."));
    setBusy(false);
    router.refresh();
  }

  async function handleCompare() {
    setBusy(true);
    setFeedback(await postJsonAction("/api/comparisons", { repositoryId: repository.id, branch, baseCommitSha: baseSha, headCommitSha: headSha }, "Commit comparison created and analyses queued.", "Comparison failed."));
    setBusy(false);
    router.refresh();
  }

  async function handleRetry(jobId: string) {
    if ((await fetch(`/api/analyses/${jobId}/retry`, { method: "POST" })).ok) router.refresh();
  }

  async function handleDelete() {
    if (!window.confirm(`Permanently delete ${repository.full_name} and all analysis records?`)) return;
    if ((await fetch(`/api/repositories/${repository.id}`, { method: "DELETE" })).ok) router.push("/repositories");
  }

  return { branches, branch, setBranch, commits, selectedSha, setSelectedSha, baseSha, setBaseSha, headSha, setHeadSha, busy, feedback, loadBranchesAndCommits, runAnalysis, handleCompare, handleRetry, handleDelete };
}

function QueuedComparisonsCard({ comparisons, commitMessagesBySha }: { readonly comparisons: readonly CommitComparisonRecord[]; readonly commitMessagesBySha?: Readonly<Record<string, string>> }) {
  if (comparisons.length === 0) return null;
  return (
    <Card className="p-6 space-y-2">
      <h2 className="font-title text-title-lg text-on-surface">Queued commit comparisons ({comparisons.length})</h2>
      {comparisons.map((c) => {
        const baseMsg = commitMessagesBySha?.[c.base_commit_sha];
        const headMsg = commitMessagesBySha?.[c.head_commit_sha];
        const pairTitle = `${baseMsg ?? c.base_commit_sha.slice(0, 7)} → ${headMsg ?? c.head_commit_sha.slice(0, 7)}`;
        return (
          <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b border-outline-variant/60 last:border-0">
            <div className="min-w-0 flex-1">
              <p className="font-mono text-mono-sm text-on-surface-variant flex items-center gap-2">
                {c.base_commit_sha.slice(0, 7)} → {c.head_commit_sha.slice(0, 7)} <Badge tone={c.status === "ready" ? "success" : "neutral"}>{c.status}</Badge>
              </p>
              {baseMsg || headMsg ? <p className="text-xs text-on-surface-variant truncate max-w-2xl" title={pairTitle}>{pairTitle}</p> : null}
            </div>
            <Link href={`/compare/${c.id}`} className="text-label-md text-secondary hover:underline shrink-0">Open comparison</Link>
          </div>
        );
      })}
    </Card>
  );
}

export function RepositoryDetailWorkspace({ repository, initialJobs, comparisons, qualityByJobId, commitMessagesBySha }: RepositoryDetailWorkspaceProps) {
  const router = useRouter();
  const { jobs } = useRealtimeRepositoryJobs(repository.id, initialJobs, () => router.refresh());
  const actions = useRepositoryActions(repository);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const latestCompleted = jobs.find((j) => j.status === "completed");
  const latestBadge = latestCompleted ? qualityByJobId?.[latestCompleted.id] : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-headline-md text-on-surface">{repository.full_name}</h1>
            {latestBadge ? <QualityGradeBadge badge={latestBadge} size="md" /> : null}
          </div>
          <p className="text-body-sm text-on-surface-variant">{repository.description ?? "Imported GitHub repository"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setSettingsOpen(true)}>
            <Settings className="w-4 h-4" aria-hidden="true" />Alert Settings
          </Button>
          <Button variant="danger" size="sm" onClick={actions.handleDelete}>
            <Trash2 className="w-4 h-4" aria-hidden="true" />Delete repository data
          </Button>
        </div>
      </div>
      {actions.feedback ? <Alert tone={actions.feedback.tone}>{actions.feedback.text}</Alert> : null}
      <BranchCommitCard branches={actions.branches} branch={actions.branch} commits={actions.commits} selectedSha={actions.selectedSha} busy={actions.busy} onLoad={actions.loadBranchesAndCommits} onBranchChange={actions.setBranch} onShaChange={actions.setSelectedSha} onAnalyze={actions.runAnalysis} />
      <JobHistoryCard jobs={jobs} qualityByJobId={qualityByJobId} commitMessagesBySha={commitMessagesBySha} onRetry={actions.handleRetry} />
      <TwoCommitCompareCard commits={actions.commits} baseSha={actions.baseSha} headSha={actions.headSha} onBaseChange={actions.setBaseSha} onHeadChange={actions.setHeadSha} onCompare={actions.handleCompare} loading={actions.busy} />
      <QueuedComparisonsCard comparisons={comparisons} commitMessagesBySha={commitMessagesBySha} />
      {settingsOpen ? (
        <RepoNotificationSettingsModal
          repositoryId={repository.id}
          repositoryFullName={repository.full_name}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}
    </div>
  );
}
