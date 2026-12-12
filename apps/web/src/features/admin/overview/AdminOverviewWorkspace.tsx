"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  FileCheck2,
  Gauge,
  Mail,
  Pause,
  Play,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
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
import { SevenDayActivityCard, UserCompositionCard } from "./AdminOverviewCharts";

export interface AdminOverviewWorkspaceProps {
  readonly userStats: AdminUserStats;
  readonly jobSummary: AdminJobSummary;
  readonly recentFailures: readonly AdminJobListItem[];
  readonly recentAudit: readonly AdminAuditItem[];
  readonly failureBreakdown: AdminFailureBreakdown;
}

function HeroQuickLinks() {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-0.5">
      <Link href="/admin/users" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-header-active text-on-header-active font-mono text-xs font-semibold hover:brightness-105 transition-all">
        <Users className="w-3.5 h-3.5" aria-hidden="true" />Manage Users
      </Link>
      <Link href="/admin/jobs" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-on-header/10 text-on-header border border-on-header/20 font-mono text-xs font-medium hover:bg-on-header/15 transition-colors">
        <Activity className="w-3.5 h-3.5" aria-hidden="true" />Jobs Monitor
      </Link>
      <Link href="/admin/email" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-on-header/10 text-on-header border border-on-header/20 font-mono text-xs font-medium hover:bg-on-header/15 transition-colors">
        <Mail className="w-3.5 h-3.5" aria-hidden="true" />Gmail SMTP
      </Link>
      <Link href="/admin/audit" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-on-header/10 text-on-header border border-on-header/20 font-mono text-xs font-medium hover:bg-on-header/15 transition-colors">
        <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />Audit Chain
      </Link>
    </div>
  );
}

function CommandHeroBanner({ userStats, jobSummary, livePaused, onToggleLive }: { readonly userStats: AdminUserStats; readonly jobSummary: AdminJobSummary; readonly livePaused: boolean; readonly onToggleLive: () => void }) {
  const successRate = `${((1 - jobSummary.failure_rate) * 100).toFixed(1)}%`;
  const healthMeta =
    jobSummary.health === "healthy"
      ? { label: "All Systems Operational", dot: "bg-success", pill: "bg-success/20 text-success border-success/40" }
      : jobSummary.health === "degraded"
        ? { label: "Queue Degraded", dot: "bg-warning", pill: "bg-warning/20 text-warning border-warning/40" }
        : { label: "Worker Offline", dot: "bg-error", pill: "bg-error/20 text-error border-error/40" };

  return (
    <section className="rounded-xl bg-header text-on-header border border-outline-variant shadow-elevated p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
      <div className="space-y-3 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-mono text-[11px] font-semibold ${healthMeta.pill}`}>
            <span className={`w-2 h-2 rounded-full ${healthMeta.dot} animate-pulse`} />
            {healthMeta.label}
          </span>
          <button type="button" onClick={onToggleLive} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-on-header/10 border border-on-header/20 font-mono text-[10px] text-on-header/85 hover:bg-on-header/15">
            {livePaused ? <Play className="w-2.5 h-2.5" aria-hidden="true" /> : <Pause className="w-2.5 h-2.5" aria-hidden="true" />}
            {livePaused ? "Live Paused" : "Live · 5s"}
          </button>
          <span className="font-mono text-[11px] text-on-header/65">{jobSummary.workers_inferred.length} worker(s) active · {jobSummary.window_hours}h window</span>
        </div>
        <div>
          <h1 className="font-headline text-headline-lg-mobile sm:text-headline-md text-on-header">Platform Operations Center</h1>
          <p className="text-xs sm:text-body-sm text-on-header/75 mt-0.5 max-w-2xl">Monitor account governance, live static-analysis throughput, outgoing Gmail delivery, and tamper-evident audit integrity.</p>
        </div>
        <HeroQuickLinks />
      </div>
      <div className="grid grid-cols-3 gap-2.5 shrink-0">
        <div className="px-3.5 py-3 rounded-lg bg-on-header/8 border border-on-header/15 text-center min-w-[92px]">
          <div className="font-mono text-xl font-bold text-secondary tabular-nums">{userStats.total}</div>
          <div className="font-mono text-[10px] uppercase text-on-header/70 mt-0.5">Accounts</div>
        </div>
        <div className="px-3.5 py-3 rounded-lg bg-on-header/8 border border-on-header/15 text-center min-w-[92px]">
          <div className="font-mono text-xl font-bold text-secondary tabular-nums">{jobSummary.counts.completed}</div>
          <div className="font-mono text-[10px] uppercase text-on-header/70 mt-0.5">Completed</div>
        </div>
        <div className="px-3.5 py-3 rounded-lg bg-on-header/8 border border-on-header/15 text-center min-w-[92px]">
          <div className="font-mono text-xl font-bold text-success tabular-nums">{successRate}</div>
          <div className="font-mono text-[10px] uppercase text-on-header/70 mt-0.5">Reliability</div>
        </div>
      </div>
    </section>
  );
}

function MetricKpiCard(props: {
  readonly label: string;
  readonly value: string | number;
  readonly sub: string;
  readonly accentBorder: string;
  readonly iconBg: string;
  readonly icon: typeof Users;
}) {
  const Icon = props.icon;
  return (
    <Card className={`p-4 space-y-2 border-t-[3px] ${props.accentBorder} hover:shadow-elevated transition-shadow`}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">{props.label}</span>
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${props.iconBg}`}>
          <Icon className="w-4 h-4" aria-hidden="true" />
        </div>
      </div>
      <div className="font-mono text-2xl font-bold text-on-surface tabular-nums">{props.value}</div>
      <div className="text-xs text-on-surface-variant">{props.sub}</div>
    </Card>
  );
}

function AllClearFailuresState({ completedTotal }: { readonly completedTotal: number }) {
  return (
    <div className="flex-1 rounded-xl border border-success/30 bg-success-container/30 p-6 flex flex-col items-center justify-center text-center space-y-2.5">
      <div className="w-11 h-11 rounded-full bg-success text-on-success flex items-center justify-center shadow-sm">
        <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
      </div>
      <div className="font-title text-title-sm text-on-success-container">Zero Failed Analysis Jobs</div>
      <p className="text-xs text-on-surface-variant max-w-xs">
        All {completedTotal} completed repository analyses finished cleanly with no worker crashes or unresolved pipeline faults.
      </p>
      <Link href="/admin/jobs" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant font-mono text-xs font-semibold text-on-surface hover:border-primary hover:text-primary transition-colors">
        Inspect Live Job Queue <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
      </Link>
    </div>
  );
}

function RecentFailuresCard({ failures, breakdown, completedTotal }: { readonly failures: readonly AdminJobListItem[]; readonly breakdown: AdminFailureBreakdown; readonly completedTotal: number }) {
  return (
    <Card className="p-5 space-y-4 flex flex-col">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${failures.length > 0 ? "bg-error-container text-on-error-container" : "bg-success-container text-on-success-container"}`}>
            {failures.length > 0 ? <ShieldAlert className="w-4 h-4" aria-hidden="true" /> : <ShieldCheck className="w-4 h-4" aria-hidden="true" />}
          </div>
          <div>
            <h2 className="font-title text-title-md text-on-surface">Failure Diagnostics</h2>
            <p className="text-[11px] text-on-surface-variant">Sanitized error tracking · zero token or source leaks</p>
          </div>
        </div>
        <Link href="/admin/jobs" className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline">
          All jobs <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>
      {breakdown.by_code.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {breakdown.by_code.slice(0, 6).map((b) => <Badge key={b.code} tone={b.retriable ? "warning" : "error"}>{b.code}: {b.count}</Badge>)}
        </div>
      ) : null}
      {failures.length === 0 ? (
        <AllClearFailuresState completedTotal={completedTotal} />
      ) : (
        <ul className="divide-y divide-outline-variant">
          {failures.map((j) => (
            <li key={j.id} className="py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <Link href={`/admin/jobs/${j.id}`} className="font-mono text-xs font-semibold text-on-surface hover:text-primary truncate block">{j.repo.label} · {j.branch}@{j.commit_short}</Link>
                <p className="text-xs text-on-surface-variant truncate">{j.failure_code ?? "FAILED"} · {j.user.username ? `@${j.user.username}` : j.user.id.slice(0, 8)} · {j.finished_at?.slice(0, 16).replace("T", " ") ?? "—"}</p>
              </div>
              <JobStatusBadge status={j.status} stage={j.stage} progress={j.progress} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function resolveAuditVisual(action: string) {
  if (action === "user_enabled") return { icon: UserCheck, cls: "bg-success-container text-on-success-container", tone: "success" as const };
  if (action === "user_disabled") return { icon: UserX, cls: "bg-error-container text-on-error-container", tone: "error" as const };
  if (action.startsWith("email_")) return { icon: Mail, cls: "bg-warning-container text-on-warning-container", tone: "warning" as const };
  if (action.includes("viewed") || action.includes("revealed")) return { icon: Eye, cls: "bg-primary/10 text-primary", tone: "neutral" as const };
  return { icon: ShieldCheck, cls: "bg-secondary-container text-on-secondary-container", tone: "neutral" as const };
}

function RecentAuditCard({ rows }: { readonly rows: readonly AdminAuditItem[] }) {
  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
            <FileCheck2 className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-title text-title-md text-on-surface">Administrative Audit Stream</h2>
            <p className="text-[11px] text-on-surface-variant">SHA-256 hash-chained immutable activity trail</p>
          </div>
        </div>
        <Link href="/admin/audit" className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline">
          Full log <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>
      {rows.length === 0 ? (
        <p className="text-body-sm text-on-surface-variant">No administrative audit entries recorded yet.</p>
      ) : (
        <ul className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
          {rows.map((a) => {
            const vis = resolveAuditVisual(a.action);
            const Icon = vis.icon;
            return (
              <li key={a.id} className="p-2.5 rounded-lg border border-outline-variant/75 bg-surface/65 flex items-center justify-between gap-3 hover:bg-surface-container/60 transition-colors">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${vis.cls}`}>
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-on-surface truncate">
                      <span className="font-semibold">{a.actor_label}</span> · <span className="font-semibold text-primary">{a.action.replace(/_/g, " ")}</span>
                      {a.target_label ? <span className="text-on-surface-variant"> ({a.target_label})</span> : ""}
                    </p>
                    <p className="font-mono text-[10px] text-on-surface-variant truncate">
                      #{a.seq} · {a.created_at.slice(0, 19).replace("T", " ")} UTC{a.reason_code ? ` · ${a.reason_code}` : ""}
                    </p>
                  </div>
                </div>
                <Badge tone={vis.tone}>{a.source}</Badge>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

export function AdminOverviewWorkspace(props: AdminOverviewWorkspaceProps) {
  const router = useRouter();
  const [livePaused, setLivePaused] = useState(false);
  const { userStats: u, jobSummary: j } = props;
  const failPct = `${(j.failure_rate * 100).toFixed(1)}%`;

  useEffect(() => {
    if (livePaused) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [livePaused, router]);

  return (
    <div className="space-y-5">
      <CommandHeroBanner userStats={u} jobSummary={j} livePaused={livePaused} onToggleLive={() => setLivePaused((p) => !p)} />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricKpiCard label="Registered Users" value={u.total} sub={`${u.active} active · ${u.disabled} disabled · ${u.admins} admin(s)`} accentBorder="border-t-primary" iconBg="bg-primary/10 text-primary" icon={Users} />
        <MetricKpiCard label="Active Queue" value={`${j.counts.pending} / ${j.counts.processing}`} sub={`Pending / Processing · Oldest ${formatAgeSeconds(j.oldest_pending_age_s)}`} accentBorder="border-t-secondary" iconBg="bg-secondary-container text-on-secondary-container" icon={Activity} />
        <MetricKpiCard label={`Failure Rate (${j.window_hours}h)`} value={failPct} sub={`${j.failed_window} failed · ${j.completed_window} completed · ${j.stale_count} stale`} accentBorder={j.failed_window > 0 ? "border-t-error" : "border-t-success"} iconBg={j.failed_window > 0 ? "bg-error-container text-on-error-container" : "bg-success-container text-on-success-container"} icon={AlertTriangle} />
        <MetricKpiCard label={`Latency p50 (${j.window_hours}h)`} value={formatDurationMs(j.duration_p50_ms)} sub={`p90 ${formatDurationMs(j.duration_p90_ms)} · ${j.workers_inferred.length} active worker(s)`} accentBorder="border-t-primary" iconBg="bg-primary/10 text-primary" icon={Gauge} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SevenDayActivityCard breakdown={props.failureBreakdown} />
        <UserCompositionCard stats={u} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <RecentFailuresCard failures={props.recentFailures} breakdown={props.failureBreakdown} completedTotal={j.counts.completed} />
        <RecentAuditCard rows={props.recentAudit} />
      </div>
    </div>
  );
}
