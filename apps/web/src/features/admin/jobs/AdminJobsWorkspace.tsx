"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Pause, Play, RefreshCw, ShieldAlert } from "lucide-react";
import {
  ADMIN_CONFIG,
  type AdminJobListItem,
  type AdminJobSummary,
  type AdminPagedResult,
} from "@gituni/contracts";
import { Alert, Badge, Card } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import { JobStatusBadge } from "@/features/repositories/JobStatusBadge";
import { formatAgeSeconds, formatDurationMs } from "@/lib/admin/masking";

export interface AdminJobsWorkspaceProps {
  readonly initialSummary: AdminJobSummary;
  readonly initialPage: AdminPagedResult<AdminJobListItem>;
  readonly initialStatus?: string;
}

interface JobFilters {
  readonly status: string;
  readonly stage: string;
  readonly trigger: string;
  readonly failureCode: string;
  readonly user: string;
  readonly repo: string;
  readonly flag: string;
  readonly page: number;
}

function HealthBanner({ summary, paused, revoked, onTogglePause, onRefresh }: { readonly summary: AdminJobSummary; readonly paused: boolean; readonly revoked: boolean; readonly onTogglePause: () => void; readonly onRefresh: () => void }) {
  const tone = summary.health === "healthy" ? "success" : summary.health === "degraded" ? "warning" : "error";
  const Icon = summary.health === "healthy" ? CheckCircle2 : summary.health === "degraded" ? AlertTriangle : ShieldAlert;
  return (
    <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={tone}><Icon className="w-3.5 h-3.5" aria-hidden="true" />Queue {summary.health}</Badge>
        <span className="font-mono text-xs text-on-surface-variant">
          Pending: <strong className="text-on-surface">{summary.counts.pending}</strong> · Processing: <strong className="text-on-surface">{summary.counts.processing}</strong> · Failed ({summary.window_hours}h): <strong className="text-error">{summary.failed_window}</strong> · Stale: <strong className="text-on-surface">{summary.stale_count}</strong> · Workers (inferred): <strong className="text-on-surface">{summary.workers_inferred.length}</strong>
        </span>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" disabled={revoked} onClick={onTogglePause}>
          {paused ? <Play className="w-3.5 h-3.5" aria-hidden="true" /> : <Pause className="w-3.5 h-3.5" aria-hidden="true" />}
          {paused ? "Resume live" : "Pause live"}
        </Button>
        <Button size="sm" variant="outline" disabled={revoked} onClick={onRefresh}>
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />Refresh
        </Button>
      </div>
    </Card>
  );
}

function JobsFilterBar({ filters, busy, onChange, onApply }: { readonly filters: JobFilters; readonly busy: boolean; readonly onChange: (p: Partial<JobFilters>) => void; readonly onApply: () => void }) {
  return (
    <Card className="p-3.5 flex flex-wrap items-center gap-2.5">
      <select aria-label="Job status" value={filters.status} onChange={(e) => onChange({ status: e.target.value })} className="h-9 px-2.5 rounded-lg border border-outline-variant bg-surface text-xs text-on-surface">
        <option value="">All statuses</option>
        <option value="pending">Pending</option>
        <option value="processing">Processing</option>
        <option value="completed">Completed</option>
        <option value="failed">Failed</option>
      </select>
      <select aria-label="Trigger type" value={filters.trigger} onChange={(e) => onChange({ trigger: e.target.value })} className="h-9 px-2.5 rounded-lg border border-outline-variant bg-surface text-xs text-on-surface">
        <option value="">All triggers</option>
        <option value="initial">Initial</option>
        <option value="reanalysis">Reanalysis</option>
        <option value="comparison">Comparison</option>
        <option value="retry">Retry</option>
      </select>
      <select aria-label="Health flag" value={filters.flag} onChange={(e) => onChange({ flag: e.target.value })} className="h-9 px-2.5 rounded-lg border border-outline-variant bg-surface text-xs text-on-surface">
        <option value="">All health flags</option>
        <option value="stale">Stale heartbeat (&gt;120s)</option>
        <option value="stuck">Stuck / backlog</option>
      </select>
      <input type="text" aria-label="Filter failure code" value={filters.failureCode} onChange={(e) => onChange({ failureCode: e.target.value })} placeholder="Failure code…" className="h-9 w-36 px-2.5 rounded-lg border border-outline-variant bg-surface font-mono text-xs text-on-surface" />
      <input type="text" aria-label="Filter username" value={filters.user} onChange={(e) => onChange({ user: e.target.value })} placeholder="User…" className="h-9 w-32 px-2.5 rounded-lg border border-outline-variant bg-surface text-xs text-on-surface" />
      <input type="text" aria-label="Filter repository" value={filters.repo} onChange={(e) => onChange({ repo: e.target.value })} placeholder="Repo / id8…" className="h-9 w-40 px-2.5 rounded-lg border border-outline-variant bg-surface text-xs text-on-surface" />
      <Button size="sm" variant="primary" loading={busy} onClick={onApply}>Apply</Button>
    </Card>
  );
}

function JobRow({ j }: { readonly j: AdminJobListItem }) {
  return (
    <tr className="hover:bg-surface-container/75 transition-colors">
      <td className="py-3 px-4"><JobStatusBadge status={j.status} stage={j.stage} progress={j.progress} /></td>
      <td className="py-3 px-3">
        <Link href={`/admin/jobs/${j.id}`} className="font-mono font-semibold text-on-surface hover:text-primary block truncate max-w-[240px]">{j.repo.label}</Link>
        <span className="font-mono text-[11px] text-on-surface-variant">{j.branch}@{j.commit_short} · {j.id.slice(0, 8)}</span>
      </td>
      <td className="py-3 px-3 font-mono text-on-surface-variant">{j.user.username ? `@${j.user.username}` : j.user.id.slice(0, 8)}</td>
      <td className="py-3 px-3 font-mono text-on-surface-variant">{j.trigger} · {j.attempt}/3</td>
      <td className="py-3 px-3 font-mono tabular-nums text-on-surface-variant"><div>W: {formatDurationMs(j.queue_wait_ms)}</div><div>D: {formatDurationMs(j.duration_ms)}</div></td>
      <td className="py-3 px-3 font-mono text-on-surface-variant">
        <div>{j.worker_short ?? "—"}</div>
        <div className="text-[11px]">{j.heartbeat_age_s !== null ? `hb ${formatAgeSeconds(j.heartbeat_age_s)}` : j.queued_at.slice(0, 16).replace("T", " ")}</div>
      </td>
      <td className="py-3 px-3">
        <div className="flex flex-wrap gap-1">
          {j.is_stale ? <Badge tone="error">Stale</Badge> : null}
          {j.is_stuck ? <Badge tone="warning">Stuck</Badge> : null}
          {j.failure_code ? <Badge tone={j.is_retriable ? "warning" : "error"}>{j.failure_code}</Badge> : null}
          <Link href={`/admin/jobs/${j.id}`} className="font-mono text-[11px] text-primary hover:underline ml-1">Inspect →</Link>
        </div>
      </td>
    </tr>
  );
}

function JobsTable({ items }: { readonly items: readonly AdminJobListItem[] }) {
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-surface border-b border-outline-variant font-mono text-[11px] uppercase text-on-surface-variant">
              <th scope="col" className="py-2.5 px-4">Status</th>
              <th scope="col" className="py-2.5 px-3">Repository / Commit</th>
              <th scope="col" className="py-2.5 px-3">User</th>
              <th scope="col" className="py-2.5 px-3">Trigger / Try</th>
              <th scope="col" className="py-2.5 px-3">Wait / Duration</th>
              <th scope="col" className="py-2.5 px-3">Worker / Heartbeat</th>
              <th scope="col" className="py-2.5 px-3">Flags / Error</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {items.length === 0 ? <tr><td colSpan={7} className="py-8 text-center text-on-surface-variant">No analysis jobs match the active filters.</td></tr> : items.map((j) => <JobRow key={j.id} j={j} />)}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function buildJobsQuery(filters: JobFilters): string {
  const qs = new URLSearchParams({ sort: "created_at", dir: "desc", page: String(filters.page), pageSize: "25" });
  if (filters.status) qs.set("status", filters.status);
  if (filters.stage) qs.set("stage", filters.stage);
  if (filters.trigger) qs.set("trigger", filters.trigger);
  if (filters.failureCode.trim()) qs.set("failureCode", filters.failureCode.trim().toUpperCase());
  if (filters.user.trim()) qs.set("user", filters.user.trim());
  if (filters.repo.trim()) qs.set("repo", filters.repo.trim());
  if (filters.flag) qs.set("flag", filters.flag);
  return qs.toString();
}

function useLiveAdminJobs(initialSummary: AdminJobSummary, initialPage: AdminPagedResult<AdminJobListItem>, filters: JobFilters) {
  const [summary, setSummary] = useState(initialSummary);
  const [pageData, setPageData] = useState(initialPage);
  const [busy, setBusy] = useState(false);
  const [paused, setPaused] = useState(false);
  const [revoked, setRevoked] = useState(false);
  const delayRef = useRef(ADMIN_CONFIG.jobs.pollSeconds * 1000);

  const refresh = useCallback(async (f: JobFilters, silent = false) => {
    if (!silent) setBusy(true);
    try {
      const [listRes, sumRes] = await Promise.all([fetch(`/api/admin/jobs?${buildJobsQuery(f)}`), fetch("/api/admin/jobs/summary?windowHours=24")]);
      if (listRes.status === 401 || listRes.status === 403 || sumRes.status === 401 || sumRes.status === 403) {
        setRevoked(true); setPaused(true); return;
      }
      if (listRes.ok && sumRes.ok) {
        setPageData((await listRes.json()) as AdminPagedResult<AdminJobListItem>);
        setSummary((await sumRes.json()) as AdminJobSummary);
        delayRef.current = ADMIN_CONFIG.jobs.pollSeconds * 1000;
      } else { delayRef.current = Math.min(60_000, delayRef.current * 2); }
    } catch { delayRef.current = Math.min(60_000, delayRef.current * 2); }
    finally { if (!silent) setBusy(false); }
  }, []);

  useEffect(() => {
    if (paused || revoked) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      if (document.visibilityState === "visible") void refresh(filters, true);
      timer = setTimeout(tick, delayRef.current);
    };
    timer = setTimeout(tick, delayRef.current);
    return () => clearTimeout(timer);
  }, [filters, paused, revoked, refresh]);

  return { summary, pageData, busy, paused, setPaused, revoked, refresh };
}

export function AdminJobsWorkspace({ initialSummary, initialPage, initialStatus = "" }: AdminJobsWorkspaceProps) {
  const [filters, setFilters] = useState<JobFilters>({ status: initialStatus, stage: "", trigger: "", failureCode: "", user: "", repo: "", flag: "", page: 1 });
  const live = useLiveAdminJobs(initialSummary, initialPage, filters);
  const totalPages = Math.max(1, Math.ceil(live.pageData.total / live.pageData.page_size));

  return (
    <div className="space-y-4">
      <div className="space-y-0.5">
        <h1 className="font-headline text-headline-md text-on-surface">Analysis Job Monitor</h1>
        <p className="text-body-sm text-on-surface-variant">Read-only operational view across all repository analysis jobs. Private repository names are masked.</p>
      </div>
      {live.revoked ? <Alert tone="error">Administrator access revoked. Live polling has been stopped.</Alert> : null}
      <HealthBanner summary={live.summary} paused={live.paused} revoked={live.revoked} onTogglePause={() => live.setPaused((p) => !p)} onRefresh={() => { void live.refresh(filters); }} />
      <JobsFilterBar filters={filters} busy={live.busy} onChange={(patch) => setFilters((f) => ({ ...f, ...patch }))} onApply={() => { const next = { ...filters, page: 1 }; setFilters(next); void live.refresh(next); }} />
      <JobsTable items={live.pageData.items} />
      <div className="flex items-center justify-between font-mono text-xs text-on-surface-variant">
        <span>Showing {live.pageData.items.length} of {live.pageData.total} jobs (page {live.pageData.page} / {totalPages})</span>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" disabled={live.busy || filters.page <= 1} onClick={() => { const next = { ...filters, page: filters.page - 1 }; setFilters(next); void live.refresh(next); }}>Previous</Button>
          <Button size="sm" variant="outline" disabled={live.busy || filters.page >= totalPages} onClick={() => { const next = { ...filters, page: filters.page + 1 }; setFilters(next); void live.refresh(next); }}>Next</Button>
        </div>
      </div>
    </div>
  );
}
