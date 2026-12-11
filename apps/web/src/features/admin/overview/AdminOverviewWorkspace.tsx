"use client";

import Link from "next/link";
import { Activity, AlertTriangle, ArrowRight, CheckCircle2, FileCheck2, ShieldAlert, Users } from "lucide-react";
import type {
  AdminAuditItem,
  AdminFailureBreakdown,
  AdminJobListItem,
  AdminJobSummary,
  AdminUserStats,
} from "@gituni/contracts";
import { Badge, Card } from "@/components/ui/Primitives";
import { JobStatusBadge } from "@/features/repositories/JobStatusBadge";
import { formatAgeSeconds, formatDurationMs } from "@/lib/admin/masking";

export interface AdminOverviewWorkspaceProps {
  readonly userStats: AdminUserStats;
  readonly jobSummary: AdminJobSummary;
  readonly recentFailures: readonly AdminJobListItem[];
  readonly recentAudit: readonly AdminAuditItem[];
  readonly failureBreakdown: AdminFailureBreakdown;
}

function HealthBadge({ health }: { readonly health: AdminJobSummary["health"] }) {
  if (health === "healthy") {
    return <Badge tone="success"><CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />Healthy</Badge>;
  }
  if (health === "degraded") {
    return <Badge tone="warning"><AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />Degraded</Badge>;
  }
  return <Badge tone="error"><ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />Worker Down</Badge>;
}

function KpiCard({ label, value, sub, icon: Icon }: { readonly label: string; readonly value: string | number; readonly sub: string; readonly icon: typeof Users }) {
  return (
    <Card className="p-4 space-y-1.5">
      <div className="flex items-center justify-between text-on-surface-variant">
        <span className="font-mono text-[11px] uppercase tracking-wider">{label}</span>
        <Icon className="w-4 h-4 text-primary" aria-hidden="true" />
      </div>
      <div className="font-mono text-2xl font-bold text-on-surface tabular-nums">{value}</div>
      <div className="text-xs text-on-surface-variant">{sub}</div>
    </Card>
  );
}

function RecentFailuresCard({ failures, breakdown }: { readonly failures: readonly AdminJobListItem[]; readonly breakdown: AdminFailureBreakdown }) {
  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-title text-title-md text-on-surface">Recent Failed Jobs</h2>
        <Link href="/admin/jobs?status=failed" className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline">
          View all <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>
      {breakdown.by_code.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {breakdown.by_code.slice(0, 6).map((b) => (
            <Badge key={b.code} tone={b.retriable ? "warning" : "error"}>
              {b.code}: {b.count}
            </Badge>
          ))}
        </div>
      ) : null}
      {failures.length === 0 ? (
        <p className="text-body-sm text-on-surface-variant">No failed analysis jobs recorded.</p>
      ) : (
        <ul className="divide-y divide-outline-variant">
          {failures.map((j) => (
            <li key={j.id} className="py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <Link href={`/admin/jobs/${j.id}`} className="font-mono text-xs font-semibold text-on-surface hover:text-primary truncate block">
                  {j.repo.label} · {j.branch}@{j.commit_short}
                </Link>
                <p className="text-xs text-on-surface-variant truncate">
                  {j.failure_code ?? "FAILED"} · {j.user.username ? `@${j.user.username}` : j.user.id.slice(0, 8)} · {j.finished_at?.slice(0, 16).replace("T", " ") ?? "—"}
                </p>
              </div>
              <JobStatusBadge status={j.status} stage={j.stage} progress={j.progress} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function RecentAuditCard({ rows }: { readonly rows: readonly AdminAuditItem[] }) {
  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-title text-title-md text-on-surface">Recent Administrative Audit</h2>
        <Link href="/admin/audit" className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline">
          Full log <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>
      {rows.length === 0 ? (
        <p className="text-body-sm text-on-surface-variant">No administrative audit entries recorded yet.</p>
      ) : (
        <ul className="divide-y divide-outline-variant">
          {rows.map((a) => (
            <li key={a.id} className="py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-xs text-on-surface truncate">
                  <span className="font-semibold">{a.actor_label}</span> → <span className="text-primary">{a.action}</span>
                  {a.target_label ? ` (${a.target_label})` : ""}
                </p>
                <p className="text-xs text-on-surface-variant truncate">
                  #{a.seq} · {a.created_at.slice(0, 19).replace("T", " ")} UTC{a.reason_code ? ` · ${a.reason_code}` : ""}
                </p>
              </div>
              <Badge tone="neutral">{a.source}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function AdminOverviewWorkspace(props: AdminOverviewWorkspaceProps) {
  const { userStats: u, jobSummary: j } = props;
  const failPct = `${(j.failure_rate * 100).toFixed(1)}%`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-on-surface">Platform Overview</h1>
          <p className="text-body-sm text-on-surface-variant">
            Real-time operational metrics for registered accounts, analysis queue health, and audit integrity.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-on-surface-variant">Queue health (inferred):</span>
          <HealthBadge health={j.health} />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard label="Registered Users" value={u.total} sub={`${u.active} active · ${u.disabled} disabled · ${u.admins} admins`} icon={Users} />
        <KpiCard label="Active Queue" value={`${j.counts.pending} / ${j.counts.processing}`} sub={`Pending / Processing · Oldest ${formatAgeSeconds(j.oldest_pending_age_s)}`} icon={Activity} />
        <KpiCard label={`Failure Rate (${j.window_hours}h)`} value={failPct} sub={`${j.failed_window} failed · ${j.completed_window} completed · ${j.stale_count} stale`} icon={AlertTriangle} />
        <KpiCard label={`Latency p50 / p90 (${j.window_hours}h)`} value={formatDurationMs(j.duration_p50_ms)} sub={`p90 ${formatDurationMs(j.duration_p90_ms)} · ${j.workers_inferred.length} worker(s) inferred`} icon={FileCheck2} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <RecentFailuresCard failures={props.recentFailures} breakdown={props.failureBreakdown} />
        <RecentAuditCard rows={props.recentAudit} />
      </div>
    </div>
  );
}
