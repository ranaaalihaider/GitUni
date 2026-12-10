"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangle, BarChart3, KeyRound, Network, Shapes, ShieldCheck } from "lucide-react";

export interface AnalysisTabsNavProps {
  readonly snapshotId: string;
  readonly findingCount: number;
  readonly secretFindingCount?: number;
}

const TABS = [
  { key: "metrics", label: "Metrics", icon: BarChart3, iconColor: "text-blue-600 dark:text-blue-400", hoverTint: "hover:bg-blue-500/10 hover:text-blue-700 dark:hover:text-blue-300" },
  { key: "findings", label: "Findings", icon: AlertTriangle, iconColor: "text-amber-600 dark:text-amber-400", hoverTint: "hover:bg-amber-500/10 hover:text-amber-700 dark:hover:text-amber-300" },
  { key: "secrets", label: "Secrets", icon: KeyRound, iconColor: "text-rose-600 dark:text-rose-400", hoverTint: "hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-300" },
  { key: "graph", label: "Dependency Graph", icon: Network, iconColor: "text-teal-600 dark:text-teal-400", hoverTint: "hover:bg-teal-500/10 hover:text-teal-700 dark:hover:text-teal-300" },
  { key: "diagrams", label: "Diagrams", icon: Shapes, iconColor: "text-violet-600 dark:text-violet-400", hoverTint: "hover:bg-violet-500/10 hover:text-violet-700 dark:hover:text-violet-300" },
] as const;

function TabBadge(props: { readonly tabKey: string; readonly active: boolean; readonly findingCount: number; readonly secretFindingCount: number }) {
  const { tabKey, active, findingCount, secretFindingCount } = props;
  if (tabKey === "findings") {
    return (
      <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${active ? "bg-on-primary/20 text-on-primary" : "bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30"}`}>
        {findingCount}
      </span>
    );
  }
  if (tabKey === "secrets") {
    return (
      <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${active ? "bg-on-primary/20 text-on-primary" : secretFindingCount > 0 ? "bg-error text-on-error shadow-sm" : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"}`}>
        {secretFindingCount}
      </span>
    );
  }
  if (tabKey === "diagrams") {
    return (
      <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${active ? "bg-on-primary/20 text-on-primary" : "bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30"}`}>
        18
      </span>
    );
  }
  return null;
}

export function AnalysisTabsNav({ snapshotId, findingCount, secretFindingCount = 0 }: AnalysisTabsNavProps) {
  const pathname = usePathname();
  return (
    <nav aria-label="Analysis views" className="flex items-center gap-1.5 overflow-x-auto font-mono text-xs">
      {TABS.map((tab) => {
        const href = `/analyses/${snapshotId}/${tab.key}`;
        const active = pathname === href || pathname.startsWith(`${href}/`);
        const isCleanSecrets = tab.key === "secrets" && secretFindingCount === 0;
        const Icon = isCleanSecrets ? ShieldCheck : tab.icon;
        const iconCls = active
          ? "text-on-primary"
          : isCleanSecrets
            ? "text-emerald-600 dark:text-emerald-400"
            : tab.iconColor;
        return (
          <Link
            key={tab.key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg transition-all duration-state-change whitespace-nowrap ${
              active
                ? "bg-primary text-on-primary shadow-btn-primary font-semibold"
                : `text-on-surface font-medium bg-surface-container-lowest/70 border border-outline-variant/60 ${tab.hoverTint}`
            }`}
          >
            <Icon className={`w-4 h-4 shrink-0 ${iconCls}`} aria-hidden="true" />
            <span>{tab.label}</span>
            <TabBadge tabKey={tab.key} active={active} findingCount={findingCount} secretFindingCount={secretFindingCount} />
          </Link>
        );
      })}
    </nav>
  );
}
