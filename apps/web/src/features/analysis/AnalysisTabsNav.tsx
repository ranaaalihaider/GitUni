"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangle, BarChart3, KeyRound, Network, Shapes } from "lucide-react";

export interface AnalysisTabsNavProps {
  readonly snapshotId: string;
  readonly findingCount: number;
  readonly secretFindingCount?: number;
}

const TABS = [
  { key: "metrics", label: "Metrics", icon: BarChart3 },
  { key: "findings", label: "Findings", icon: AlertTriangle },
  { key: "secrets", label: "Secrets", icon: KeyRound },
  { key: "graph", label: "Dependency Graph", icon: Network },
  { key: "diagrams", label: "Diagrams", icon: Shapes },
] as const;

export function AnalysisTabsNav({ snapshotId, findingCount, secretFindingCount = 0 }: AnalysisTabsNavProps) {
  const pathname = usePathname();
  return (
    <nav aria-label="Analysis views" className="flex items-center gap-1 overflow-x-auto font-mono text-xs">
      {TABS.map((tab) => {
        const href = `/analyses/${snapshotId}/${tab.key}`;
        const active = pathname === href || pathname.startsWith(`${href}/`);
        const Icon = tab.icon;
        const iconWarn = (tab.key === "findings" || (tab.key === "secrets" && secretFindingCount > 0)) && !active;
        return (
          <Link
            key={tab.key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded transition-colors duration-state-change whitespace-nowrap ${
              active
                ? "bg-primary text-on-primary shadow-btn-primary font-semibold"
                : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
            }`}
          >
            <Icon className={`w-3.5 h-3.5 shrink-0 ${iconWarn ? "text-error" : tab.key === "secrets" && !active ? "text-emerald-600 dark:text-emerald-400" : ""}`} aria-hidden="true" />
            <span>{tab.label}</span>
            {tab.key === "findings" ? (
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${active ? "bg-on-primary/15 text-on-primary" : "bg-error-container text-on-error-container"}`}>
                {findingCount}
              </span>
            ) : tab.key === "secrets" ? (
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${active ? "bg-on-primary/15 text-on-primary" : secretFindingCount > 0 ? "bg-error text-on-error" : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"}`}>
                {secretFindingCount}
              </span>
            ) : tab.key === "diagrams" ? (
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${active ? "bg-on-primary/15 text-on-primary" : "bg-primary-container text-on-primary-container"}`}>
                18
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
