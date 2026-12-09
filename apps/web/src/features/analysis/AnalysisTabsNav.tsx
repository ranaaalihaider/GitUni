"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangle, BarChart3, BookOpen, Network, Shapes } from "lucide-react";

export interface AnalysisTabsNavProps {
  readonly snapshotId: string;
  readonly findingCount: number;
}

const TABS = [
  { key: "metrics", label: "Metrics", icon: BarChart3 },
  { key: "findings", label: "Findings", icon: AlertTriangle },
  { key: "graph", label: "Dependency Graph", icon: Network },
  { key: "diagrams", label: "Diagrams", icon: Shapes },
  { key: "wiki", label: "Wiki & ArchMap", icon: BookOpen },
] as const;

export function AnalysisTabsNav({ snapshotId, findingCount }: AnalysisTabsNavProps) {
  const pathname = usePathname();
  return (
    <nav aria-label="Analysis views" className="flex flex-row lg:flex-col gap-1 overflow-x-auto font-mono text-xs">
      {TABS.map((tab) => {
        const href = `/analyses/${snapshotId}/${tab.key}`;
        const active = pathname === href || pathname.startsWith(`${href}/`);
        const Icon = tab.icon;
        return (
          <Link
            key={tab.key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`inline-flex items-center justify-between gap-2 px-3 py-2 rounded transition-colors duration-state-change whitespace-nowrap ${
              active
                ? "bg-primary-container text-on-primary-container border border-primary/35 font-semibold"
                : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container border border-transparent"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Icon className={`w-4 h-4 shrink-0 ${tab.key === "findings" && !active ? "text-error" : ""}`} aria-hidden="true" />
              <span>{tab.label}</span>
            </span>
            {tab.key === "findings" ? (
              <span className="px-1.5 py-0.5 rounded bg-error-container text-on-error-container text-[11px] font-bold tabular-nums">
                {findingCount}
              </span>
            ) : tab.key === "diagrams" ? (
              <span className="px-1.5 py-0.5 rounded bg-primary text-on-primary text-[11px] font-bold tabular-nums">
                17
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
