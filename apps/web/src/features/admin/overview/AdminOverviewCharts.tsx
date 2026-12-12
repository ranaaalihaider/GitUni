"use client";

import { BarChart3, CheckCircle2, Github, MailCheck, Users } from "lucide-react";
import type { AdminFailureBreakdown, AdminUserStats } from "@gituni/contracts";
import { Badge, Card } from "@/components/ui/Primitives";

function formatShortDay(isoDay: string): string {
  const parts = isoDay.split("-");
  if (parts.length !== 3) return isoDay.slice(5);
  return `${parts[1]}/${parts[2]}`;
}

export function SevenDayActivityCard({ breakdown }: { readonly breakdown: AdminFailureBreakdown }) {
  const days = breakdown.by_day.slice(-7);
  const totalCompleted = days.reduce((acc, d) => acc + d.completed, 0);
  const totalFailed = days.reduce((acc, d) => acc + d.failed, 0);
  const maxTotal = Math.max(1, ...days.map((d) => d.completed + d.failed));

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
            <BarChart3 className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-title text-title-md text-on-surface">7-Day Analysis Throughput</h2>
            <p className="text-[11px] text-on-surface-variant">Completed vs. failed commit analysis jobs per day</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[11px]">
          <Badge tone="success">{totalCompleted} completed</Badge>
          <Badge tone={totalFailed > 0 ? "error" : "neutral"}>{totalFailed} failed</Badge>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-2.5 items-end h-36 pt-3 px-2 rounded-xl bg-surface border border-outline-variant/70">
        {days.length === 0 ? (
          <div className="col-span-7 text-center text-xs text-on-surface-variant self-center">No 7-day activity recorded yet.</div>
        ) : (
          days.map((d) => {
            const total = d.completed + d.failed;
            const okH = Math.round((d.completed / maxTotal) * 86);
            const failH = Math.round((d.failed / maxTotal) * 86);
            return (
              <div key={d.day} className="flex flex-col items-center gap-1.5 h-full justify-end pb-2" title={`${d.day}: ${d.completed} completed, ${d.failed} failed`}>
                <span className="font-mono text-[10px] font-semibold text-on-surface-variant tabular-nums">{total > 0 ? total : ""}</span>
                <div className="w-full max-w-[34px] flex flex-col-reverse items-center gap-0.5 min-h-[4px]">
                  {d.completed > 0 ? <div className="w-full rounded-t bg-success transition-all" style={{ height: `${Math.max(8, okH)}px` }} /> : null}
                  {d.failed > 0 ? <div className="w-full rounded-t bg-error transition-all" style={{ height: `${Math.max(8, failH)}px` }} /> : null}
                  {total === 0 ? <div className="w-full h-1 rounded bg-outline-variant/60" /> : null}
                </div>
                <span className="font-mono text-[10px] text-on-surface-variant">{formatShortDay(d.day)}</span>
              </div>
            );
          })
        )}
      </div>
    </Card>
  );
}

function RatioBar({ label, count, total, barClass }: { readonly label: string; readonly count: number; readonly total: number; readonly barClass: string }) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-on-surface font-medium">{label}</span>
        <span className="font-mono text-on-surface-variant tabular-nums">{count} <span className="text-[10px]">({pct}%)</span></span>
      </div>
      <div className="h-2 w-full rounded-full bg-surface-container overflow-hidden">
        <div className={`h-full rounded-full transition-all ${barClass}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function UserCompositionCard({ stats }: { readonly stats: AdminUserStats }) {
  const verified = Math.max(0, stats.total - stats.unverified);
  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-secondary-container text-on-secondary-container flex items-center justify-center">
            <Users className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-title text-title-md text-on-surface">Account Composition &amp; Health</h2>
            <p className="text-[11px] text-on-surface-variant">Live role, verification, and GitHub connection coverage</p>
          </div>
        </div>
        <Badge tone="neutral">+{stats.new_7d} (7d) · +{stats.new_30d} (30d)</Badge>
      </div>

      <div className="space-y-3">
        <RatioBar label="Active Accounts" count={stats.active} total={stats.total} barClass="bg-success" />
        <RatioBar label="Email Verified" count={verified} total={stats.total} barClass="bg-primary" />
        <RatioBar label="GitHub Connected" count={stats.github_active} total={stats.total} barClass="bg-secondary" />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-outline-variant">
        <div className="p-2.5 rounded-lg bg-surface border border-outline-variant/70 text-center">
          <div className="font-mono text-base font-bold text-on-surface tabular-nums">{stats.by_category.student}</div>
          <div className="font-mono text-[10px] uppercase text-on-surface-variant">Students</div>
        </div>
        <div className="p-2.5 rounded-lg bg-surface border border-outline-variant/70 text-center">
          <div className="font-mono text-base font-bold text-on-surface tabular-nums">{stats.by_category.developer}</div>
          <div className="font-mono text-[10px] uppercase text-on-surface-variant">Developers</div>
        </div>
        <div className="p-2.5 rounded-lg bg-surface border border-outline-variant/70 text-center">
          <div className="font-mono text-base font-bold text-on-surface tabular-nums">{stats.by_category.recruiter}</div>
          <div className="font-mono text-[10px] uppercase text-on-surface-variant">Recruiters</div>
        </div>
        <div className="p-2.5 rounded-lg bg-warning-container/45 border border-warning/35 text-center">
          <div className="font-mono text-base font-bold text-on-warning-container tabular-nums">{stats.admins}</div>
          <div className="font-mono text-[10px] uppercase text-on-warning-container">Sys Admins</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-on-surface-variant">
        <span className="inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-success" aria-hidden="true" />{stats.disabled} disabled</span>
        <span className="inline-flex items-center gap-1"><MailCheck className="w-3.5 h-3.5 text-primary" aria-hidden="true" />{stats.unverified} unverified</span>
        <span className="inline-flex items-center gap-1"><Github className="w-3.5 h-3.5 text-on-surface" aria-hidden="true" />{stats.github_active} OAuth linked</span>
      </div>
    </Card>
  );
}
