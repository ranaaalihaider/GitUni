"use client";

import { useState } from "react";
import { Award, AlertTriangle, OctagonAlert } from "lucide-react";
import type { QualityBadgeSummary } from "@gituni/contracts";
import { QualityScorecardModal } from "./QualityScorecardModal";

export interface QualityGradeBadgeProps {
  readonly scoreToken?: string;
  readonly badge: QualityBadgeSummary;
  readonly size?: "sm" | "md";
  readonly variant?: "pill" | "meter";
}

function getBadgeStyle(grade: QualityBadgeSummary["grade"]) {
  if (grade === "good") {
    return {
      cls: "bg-success-container text-on-success-container border-success/35 hover:bg-success hover:text-on-success",
      barCls: "bg-primary",
      numCls: "text-primary",
      Icon: Award,
    };
  }
  if (grade === "average") {
    return {
      cls: "bg-warning-container text-on-warning-container border-warning/35 hover:bg-warning hover:text-on-warning",
      barCls: "bg-warning",
      numCls: "text-warning",
      Icon: AlertTriangle,
    };
  }
  return {
    cls: "bg-error-container text-on-error-container border-error/35 hover:bg-error hover:text-on-error",
    barCls: "bg-error",
    numCls: "text-error",
    Icon: OctagonAlert,
  };
}

export function QualityGradeBadge({ badge, scoreToken, size = "sm", variant = "pill" }: QualityGradeBadgeProps) {
  const [open, setOpen] = useState(false);
  const { cls, barCls, numCls, Icon } = getBadgeStyle(badge.grade);
  const pad = size === "md" ? "h-8 px-3 text-label-md" : "h-6 px-2.5 text-label-sm";

  if (variant === "meter") {
    return (
      <>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setOpen(true); }}
          title={`${badge.gradeLabel} (${badge.overallScore}/100) — click to inspect weighted scorecard & AI summary`}
          aria-label={`Repository quality ${badge.gradeLabel} (${badge.overallScore}/100) — click to view weighted metrics table`}
          className="group flex items-center gap-3 w-44 text-left rounded px-1.5 py-1 hover:bg-surface-container-high/70 transition-colors cursor-pointer"
        >
          <span className={`font-mono text-lg font-bold tabular-nums leading-none ${numCls}`}>{badge.overallScore}</span>
          <div className="flex-1 space-y-1 min-w-0">
            <div className="h-1.5 w-full bg-surface rounded-full overflow-hidden border border-outline-variant">
              <div className={`h-full rounded-full ${barCls}`} style={{ width: `${badge.overallScore}%` }} />
            </div>
            <div className="flex items-center justify-between font-mono text-[10px] text-on-surface-variant">
              <span className="uppercase tracking-wide font-semibold group-hover:text-on-surface">{badge.gradeLabel}</span>
              <span>/100</span>
            </div>
          </div>
        </button>
        {open ? <QualityScorecardModal snapshotId={badge.snapshotId} scoreToken={scoreToken} onClose={() => setOpen(false)} /> : null}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        title="Click to inspect weighted static-analysis scorecard & AI summary"
        aria-label={`Repository quality ${badge.gradeLabel} (${badge.overallScore}/100) — click to view weighted metrics table`}
        className={`inline-flex items-center gap-1.5 rounded-full border font-label font-semibold shadow-xs transition-all cursor-pointer ${pad} ${cls}`}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{badge.gradeLabel}</span>
        <span className="font-mono opacity-90">· {badge.overallScore}/100</span>
      </button>
      {open ? <QualityScorecardModal snapshotId={badge.snapshotId} scoreToken={scoreToken} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
