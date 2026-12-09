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
    <nav aria-label="Analysis views" className="flex flex-row lg:flex-col gap-1.5 overflow-x-auto">
      {TABS.map((tab) => {
        const href = `/analyses/${snapshotId}/${tab.key}`;
        const active = pathname === href || pathname.startsWith(`${href}/`);
        const Icon = tab.icon;
        return (
          <Link
            key={tab.key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`inline-flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-md text-label-lg transition-colors duration-state-change whitespace-nowrap ${
              active
                ? "bg-header-active text-on-header-active shadow-btn-primary font-semibold"
                : "text-on-header/85 hover:text-on-header hover:bg-header-subtle"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
            </span>
            {tab.key === "findings" ? (
              <span className="px-2 py-0.5 rounded-full bg-warning text-on-warning font-label text-label-sm tabular-nums">
                {findingCount}
              </span>
            ) : tab.key === "diagrams" ? (
              <span className="px-2 py-0.5 rounded-full bg-secondary text-on-secondary font-label text-label-sm tabular-nums">
                17
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
