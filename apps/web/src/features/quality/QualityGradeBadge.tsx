"use client";

import { useState } from "react";
import { Award, AlertTriangle, OctagonAlert } from "lucide-react";
import type { QualityBadgeSummary } from "@gituni/contracts";
import { QualityScorecardModal } from "./QualityScorecardModal";

export interface QualityGradeBadgeProps {
  readonly badge: QualityBadgeSummary;
  readonly size?: "sm" | "md";
}

function getBadgeStyle(grade: QualityBadgeSummary["grade"]) {
  if (grade === "good") {
    return {
      cls: "bg-success-container text-on-success-container border-success/35 hover:bg-success hover:text-on-success",
      Icon: Award,
    };
  }
  if (grade === "average") {
    return {
      cls: "bg-warning-container text-on-warning-container border-warning/35 hover:bg-warning hover:text-on-warning",
      Icon: AlertTriangle,
    };
  }
  return {
    cls: "bg-error-container text-on-error-container border-error/35 hover:bg-error hover:text-on-error",
    Icon: OctagonAlert,
  };
}

export function QualityGradeBadge({ badge, size = "sm" }: QualityGradeBadgeProps) {
  const [open, setOpen] = useState(false);
  const { cls, Icon } = getBadgeStyle(badge.grade);
  const pad = size === "md" ? "h-8 px-3 text-label-md" : "h-6 px-2.5 text-label-sm";

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        title="Click to inspect weighted static-analysis scorecard & AI summary"
        aria-label={`Repository quality ${badge.gradeLabel} (${badge.overallScore}/100) — click to view weighted metrics table`}
        className={`inline-flex items-center gap-1.5 rounded-full border font-label font-semibold shadow-xs transition-all cursor-pointer ${pad} ${cls}`}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{badge.gradeLabel}</span>
        <span className="font-mono opacity-90">· {badge.overallScore}/100</span>
      </button>
      {open ? <QualityScorecardModal snapshotId={badge.snapshotId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
