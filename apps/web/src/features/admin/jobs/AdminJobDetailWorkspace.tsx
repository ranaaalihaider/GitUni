"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, AlertTriangle, ArrowLeft, Check, ChevronDown, ChevronRight, Copy, Info, ShieldAlert } from "lucide-react";
import type { AdminJobDetail, AdminJobEventItem, JobDiagnosticV1 } from "@gituni/contracts";
import { Alert, Badge, Card } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import { JobStatusBadge } from "@/features/repositories/JobStatusBadge";
import { formatDurationMs } from "@/lib/admin/masking";

function buildSupportSummary(job: AdminJobDetail): string {
  return [
    "GitUni Analysis Job Support Summary",
    `Job ID: ${job.id}`,
    `Repository: ${job.repo.label} (${job.branch}@${job.commit_short})`,
    `Status: ${job.status} (stage=${job.stage}, attempt=${job.attempt}/3)`,
    `Failure Code: ${job.failure_code ?? "none"} (retriable=${job.is_retriable})`,
    `Queued: ${job.queued_at}`,
    `Started: ${job.started_at ?? "—"}`,
    `Finished: ${job.finished_at ?? "—"}`,
  ].join("\n");
}

function DiagnosticDetails({ diag }: { readonly diag: JobDiagnosticV1 }) {
  const [showTrace, setShowTrace] = useState(false);
  return (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono">
        <div className="rounded-lg border border-outline-variant bg-surface p-2.5"><span className="block text-[10px] uppercase text-on-surface-variant">Code</span><span className="text-error font-semibold">{diag.failure_code}</span></div>
        <div className="rounded-lg border border-outline-variant bg-surface p-2.5"><span className="block text-[10px] uppercase text-on-surface-variant">Error Class</span><span className="text-on-surface">{diag.error_class}</span></div>
        <div className="rounded-lg border border-outline-variant bg-surface p-2.5"><span className="block text-[10px] uppercase text-on-surface-variant">Stage</span><span className="text-on-surface">{diag.stage}</span></div>
        <div className="rounded-lg border border-outline-variant bg-surface p-2.5"><span className="block text-[10px] uppercase text-on-surface-variant">Redaction Hits</span><span className="text-on-surface">{diag.redaction.rules_hit}{diag.redaction.truncated ? " (truncated)" : ""}</span></div>
      </div>
      {diag.message ? <div className="rounded-lg border border-outline-variant bg-surface p-3 font-mono text-xs text-on-surface break-words">{diag.message}</div> : null}
      {diag.failing_file ? <p className="font-mono text-on-surface-variant">Failing relative path: <span className="text-on-surface">{diag.failing_file.path}{diag.failing_file.line ? `:${diag.failing_file.line}` : ""}</span></p> : null}
      {diag.stack && diag.stack.length > 0 ? (
        <div className="space-y-1.5">
          <button type="button" onClick={() => setShowTrace((s) => !s)} className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline">
            {showTrace ? <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />}
            {showTrace ? "Hide technical trace" : `Show technical trace (${diag.stack.length} GitUni frames)`}
          </button>
          {showTrace ? <pre className="p-3 rounded-lg border border-outline-variant bg-surface font-mono text-[11px] text-on-surface overflow-x-auto">{diag.stack.join("\n")}</pre> : null}
        </div>
      ) : null}
    </div>
  );
}

function DiagnosticCard({ job }: { readonly job: AdminJobDetail }) {
  const tone = job.diagnostic_status === "present" ? "secondary" : job.diagnostic_status === "guard_filtered" ? "warning" : "neutral";
  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-title text-title-md text-on-surface">Sanitized Failure Diagnostic</h2>
        <Badge tone={tone}>{job.diagnostic_status}</Badge>
      </div>
      {job.diagnostic_status === "guard_filtered" ? (
        <Alert tone="warning">Read-time admin payload guard redacted potentially sensitive content from this diagnostic. An audit event was recorded.</Alert>
      ) : null}
      {job.diagnostic ? (
        <DiagnosticDetails diag={job.diagnostic} />
      ) : (
        <p className="text-body-sm text-on-surface-variant">
          {job.status === "failed"
            ? `No structured diagnostic recorded (legacy failure or fail-closed omission). User-safe message: ${job.failure_message ?? "none"}`
            : "Diagnostics are recorded only when an analysis job fails."}
        </p>
      )}
    </Card>
  );
}

function EventTimelineCard({ events }: { readonly events: readonly AdminJobEventItem[] }) {
  return (
    <Card className="p-5 space-y-3">
      <h2 className="font-title text-title-md text-on-surface">Lifecycle Timeline ({events.length})</h2>
      {events.length === 0 ? (
        <p className="text-body-sm text-on-surface-variant">No lifecycle events recorded for this job.</p>
      ) : (
        <ul className="divide-y divide-outline-variant text-xs">
          {events.map((ev, i) => {
            const Icon = ev.level === "error" ? AlertCircle : ev.level === "warn" ? AlertTriangle : Info;
            const tone = ev.level === "error" ? "text-error" : ev.level === "warn" ? "text-warning" : "text-primary";
            return (
              <li key={`${ev.ts}-${i}`} className="py-2.5 flex items-start gap-2.5">
                <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${tone}`} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono">
                    <span className="font-semibold text-on-surface">{ev.stage}</span>
                    {ev.code ? <Badge tone={ev.level === "error" ? "error" : "neutral"}>{ev.code}</Badge> : null}
                    <span className="text-on-surface-variant text-[11px]">{ev.ts.slice(0, 19).replace("T", " ")} UTC</span>
                  </div>
                  <p className="text-on-surface mt-0.5 break-words">{ev.message}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function JobDetailHeader({ job, copied, onCopy }: { readonly job: AdminJobDetail; readonly copied: boolean; readonly onCopy: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1">
        <Link href="/admin/jobs" className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline">
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />Back to Analysis Jobs
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-mono text-title-lg font-bold text-on-surface">{job.repo.label}</h1>
          <JobStatusBadge status={job.status} stage={job.stage} progress={job.progress} />
          {job.is_stale ? <Badge tone="error"><ShieldAlert className="w-3 h-3" aria-hidden="true" />Stale</Badge> : null}
          {job.is_retriable ? <Badge tone="warning">Retriable</Badge> : null}
        </div>
        <p className="font-mono text-xs text-on-surface-variant">
          Job {job.id} · {job.branch}@{job.commit_short} · User {job.user.username ? `@${job.user.username}` : job.user.id.slice(0, 8)} · Snapshot {job.snapshot_persisted ? "persisted" : "none"}
        </p>
      </div>
      <Button size="sm" variant="outline" onClick={onCopy}>
        {copied ? <Check className="w-3.5 h-3.5 text-success" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
        {copied ? "Copied summary" : "Copy support summary"}
      </Button>
    </div>
  );
}

export function AdminJobDetailWorkspace({ job }: { readonly job: AdminJobDetail }) {
  const [copied, setCopied] = useState(false);
  const timingEntries = Object.entries(job.stage_timings ?? {});

  async function handleCopySummary() {
    await navigator.clipboard.writeText(buildSupportSummary(job));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-4">
      <JobDetailHeader job={job} copied={copied} onCopy={() => { void handleCopySummary(); }} />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
        <Card className="p-3"><span className="block text-[10px] uppercase text-on-surface-variant">Queue Wait</span><span className="text-base font-bold text-on-surface">{formatDurationMs(job.queue_wait_ms)}</span></Card>
        <Card className="p-3"><span className="block text-[10px] uppercase text-on-surface-variant">Run Duration</span><span className="text-base font-bold text-on-surface">{formatDurationMs(job.duration_ms)}</span></Card>
        <Card className="p-3"><span className="block text-[10px] uppercase text-on-surface-variant">Attempt</span><span className="text-base font-bold text-on-surface">{job.attempt} / 3</span></Card>
        <Card className="p-3"><span className="block text-[10px] uppercase text-on-surface-variant">Worker</span><span className="text-base font-bold text-on-surface">{job.worker_short ?? "—"}</span></Card>
      </div>
      {timingEntries.length > 0 ? (
        <Card className="p-4 space-y-2">
          <h2 className="font-mono text-xs font-bold uppercase text-on-surface-variant">Stage Timings</h2>
          <div className="flex flex-wrap gap-2 font-mono text-xs">
            {timingEntries.map(([stage, ms]) => <span key={stage} className="px-2.5 py-1 rounded bg-surface border border-outline-variant text-on-surface">{stage}: <strong>{formatDurationMs(ms)}</strong></span>)}
          </div>
        </Card>
      ) : null}
      <DiagnosticCard job={job} />
      <EventTimelineCard events={job.events} />
    </div>
  );
}
