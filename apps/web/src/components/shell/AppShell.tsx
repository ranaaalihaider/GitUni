"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, ChevronRight, FileCheck2, FolderGit2, GitCompare, KeyRound, LayoutDashboard, Menu, Network, PanelLeftClose, PanelLeftOpen, Settings, Shapes, ShieldCheck, Users, X } from "lucide-react";
import type { ProfileCategory } from "@gituni/contracts";
import { signOutAction } from "@/features/auth/actions";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { BrandMark, BrandWordmark } from "@/components/ui/BrandLogo";

export interface AppShellUser {
  readonly displayName: string;
  readonly username: string | null;
  readonly category: ProfileCategory | null;
  readonly avatarUrl: string | null;
}

export interface AppShellProps {
  readonly user: AppShellUser;
  readonly latestSnapshotId?: string | null;
  readonly isAdmin?: boolean;
  readonly children: ReactNode;
}

interface NavItem {
  readonly key: string;
  readonly href: string;
  readonly label: string;
  readonly icon: typeof FolderGit2;
  readonly badge?: string;
}

function buildNavItems(latestSnapshotId: string | null | undefined, isAdmin: boolean): readonly NavItem[] {
  if (isAdmin) {
    return [
      { key: "admin-overview", href: "/admin", label: "Overview", icon: LayoutDashboard },
      { key: "admin-users", href: "/admin/users", label: "Users", icon: Users },
      { key: "admin-jobs", href: "/admin/jobs", label: "Analysis Jobs", icon: Activity },
      { key: "admin-audit", href: "/admin/audit", label: "Audit Log", icon: FileCheck2 },
      { key: "settings", href: "/settings/profile", label: "Settings", icon: Settings },
    ];
  }
  const graphHref = latestSnapshotId ? `/analyses/${latestSnapshotId}/graph` : "/repositories";
  const diagramsHref = latestSnapshotId ? `/analyses/${latestSnapshotId}/diagrams` : "/repositories";
  const secretsHref = latestSnapshotId ? `/analyses/${latestSnapshotId}/secrets` : "/repositories";
  return [
    { key: "repositories", href: "/repositories", label: "Repositories", icon: FolderGit2 },
    { key: "graph", href: graphHref, label: "Graph", icon: Network },
    { key: "diagrams", href: diagramsHref, label: "Diagrams", icon: Shapes, badge: "18" },
    { key: "secrets", href: secretsHref, label: "Secrets", icon: KeyRound },
    { key: "compare", href: "/compare", label: "Compare", icon: GitCompare },
    { key: "settings", href: "/settings/profile", label: "Settings", icon: Settings },
  ];
}

function isNavItemActive(key: string, pathname: string): boolean {
  if (key === "admin-overview") return pathname === "/admin";
  if (key === "admin-users") return pathname === "/admin/users" || pathname.startsWith("/admin/users/");
  if (key === "admin-jobs") return pathname === "/admin/jobs" || pathname.startsWith("/admin/jobs/");
  if (key === "admin-audit") return pathname === "/admin/audit" || pathname.startsWith("/admin/audit/");
  if (key === "graph") return pathname.endsWith("/graph") || pathname.includes("/graph/");
  if (key === "diagrams") return pathname.endsWith("/diagrams") || pathname.includes("/diagrams/");
  if (key === "secrets") return pathname.endsWith("/secrets") || pathname.includes("/secrets/");
  if (key === "repositories") return pathname === "/repositories" || pathname.startsWith("/repositories/");
  if (key === "compare") return pathname === "/compare" || pathname.startsWith("/compare/");
  if (key === "settings") return pathname.startsWith("/settings");
  return false;
}

function resolveSectionLabel(pathname: string, isAdmin: boolean): string {
  if (pathname === "/admin") return "Admin Overview";
  if (pathname.startsWith("/admin/users")) return "Admin · Users";
  if (pathname.startsWith("/admin/jobs")) return "Admin · Jobs";
  if (pathname.startsWith("/admin/audit")) return "Admin · Audit";
  if (pathname.startsWith("/admin")) return "Admin";
  if (pathname.includes("/diagrams")) return "diagrams";
  if (pathname.includes("/graph")) return "graph";
  if (pathname.includes("/secrets")) return "secrets";
  if (pathname.includes("/findings")) return "findings";
  if (pathname.includes("/metrics")) return "metrics";
  if (pathname.startsWith("/compare")) return "compare";
  if (pathname.startsWith("/settings")) return isAdmin ? "Admin · Settings" : "settings";
  return isAdmin ? "Admin Overview" : "repositories";
}

function SidebarNavLinks({ pathname, items, expanded }: { readonly pathname: string; readonly items: readonly NavItem[]; readonly expanded: boolean }) {
  return (
    <nav aria-label="Workspace rail" className={`flex flex-col gap-2 ${expanded ? "w-full px-2.5" : "items-center"}`}>
      {items.map(({ key, href, label, icon: Icon, badge }) => {
        const active = isNavItemActive(key, pathname);
        return (
          <Link
            key={key}
            href={href}
            title={expanded ? undefined : label}
            aria-label={label}
            className={`rounded-md flex items-center transition-all duration-state-change ${
              expanded ? "w-full h-9 px-2.5 gap-2.5 justify-between" : "w-9 h-9 justify-center"
            } ${
              active
                ? "bg-header-active text-on-header-active shadow-btn-primary font-semibold"
                : "text-on-header/70 hover:text-on-header hover:bg-header-subtle"
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
              {expanded ? <span className="font-mono text-xs truncate">{label}</span> : null}
            </span>
            {expanded && badge ? (
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${active ? "bg-on-header-active/15 text-on-header-active" : "bg-header-subtle text-on-header/80"}`}>
                {badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

function CollapsibleSidebar(props: {
  readonly pathname: string;
  readonly homeHref: string;
  readonly items: readonly NavItem[];
  readonly expanded: boolean;
  readonly pinned: boolean;
  readonly onHoverChange: (hovered: boolean) => void;
  readonly onTogglePin: () => void;
}) {
  const { pathname, homeHref, items, expanded, pinned, onHoverChange, onTogglePin } = props;
  const PinIcon = pinned ? PanelLeftClose : PanelLeftOpen;
  const pinLabel = pinned ? "Close sidebar" : "Pin sidebar open";
  return (
    <aside
      aria-label="Primary sidebar"
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      className={`hidden md:flex shrink-0 bg-header border-r border-outline-variant pb-3.5 flex-col justify-between sticky top-0 h-screen transition-[width] duration-200 ${
        expanded ? "w-52 items-stretch" : "w-14 items-center"
      }`}
    >
      <div className={`flex flex-col w-full ${expanded ? "items-stretch" : "items-center"}`}>
        <div className={`w-full h-14 shrink-0 bg-surface-container-lowest border-b border-outline-variant flex items-center ${expanded ? "justify-between px-3.5" : "justify-center"}`}>
          <Link href={homeHref} title="GitUni Home" aria-label="GitUni home" className="inline-flex items-center gap-2 rounded-lg transition-transform hover:scale-[1.02]">
            <BrandMark size={30} />
            {expanded ? <BrandWordmark className="text-base" /> : null}
          </Link>
          {expanded ? (
            <button type="button" onClick={onTogglePin} title={pinLabel} aria-label={pinLabel} className="w-8 h-8 rounded-md flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors">
              <PinIcon className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <div className={`flex flex-col gap-2.5 pt-3 w-full ${expanded ? "items-stretch" : "items-center"}`}>
          {!expanded ? (
            <button type="button" onClick={onTogglePin} title={pinLabel} aria-label={pinLabel} className="w-9 h-9 rounded-md flex items-center justify-center text-on-header/75 hover:text-on-header hover:bg-header-subtle transition-colors">
              <PinIcon className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : null}
          <SidebarNavLinks pathname={pathname} items={items} expanded={expanded} />
        </div>
      </div>
      <span className={`font-mono text-[10px] text-on-header/50 select-none ${expanded ? "px-3.5" : ""}`}>
        {expanded ? "GitUni · v2.1" : "v2"}
      </span>
    </aside>
  );
}

function TopCommandBar({ user, pathname, isAdmin, homeHref, mobileOpen, sidebarExpanded, onToggleMobile }: { readonly user: AppShellUser; readonly pathname: string; readonly isAdmin: boolean; readonly homeHref: string; readonly mobileOpen: boolean; readonly sidebarExpanded: boolean; readonly onToggleMobile: () => void }) {
  const section = resolveSectionLabel(pathname, isAdmin);
  return (
    <header className="sticky top-0 z-40 h-14 border-b border-outline-variant bg-surface-container-lowest/95 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-2.5 min-w-0">
        <button type="button" aria-label={mobileOpen ? "Close menu" : "Open menu"} onClick={onToggleMobile} className="md:hidden p-1.5 rounded border border-outline-variant bg-surface-container text-on-surface">
          {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
        </button>
        <Link href={homeHref} title="GitUni Home" aria-label="GitUni home" className={`inline-flex items-center gap-2 shrink-0 transition-transform hover:scale-[1.02] ${sidebarExpanded ? "md:hidden" : ""}`}>
          <BrandMark size={28} className="md:hidden" />
          <BrandWordmark className="text-base" />
        </Link>
        <ChevronRight className={`w-3.5 h-3.5 text-on-surface-variant/60 shrink-0 ${sidebarExpanded ? "md:hidden" : ""}`} aria-hidden="true" />
        <span className="px-2.5 py-0.5 rounded-full bg-primary/10 border border-primary/25 font-mono text-xs font-semibold text-primary capitalize truncate">
          {section}
        </span>
      </div>
      <div className="flex items-center gap-2.5 font-mono text-xs shrink-0">
        <ThemeToggle />
        {isAdmin ? (
          <span className="hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-warning-container text-on-warning-container border border-warning/40 font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            System Admin
          </span>
        ) : user.category ? (
          <span className="hidden lg:inline-flex px-2 py-0.5 rounded bg-secondary-container text-on-secondary-container border border-secondary/35 font-semibold capitalize">
            {user.category}
          </span>
        ) : null}
        <Link href="/settings/profile" className="inline-flex items-center gap-2 text-on-surface font-medium hover:text-primary transition-colors">
          {user.avatarUrl ? (
            <img src={user.avatarUrl} alt={user.displayName} className="w-6 h-6 rounded-full object-cover border border-outline-variant" />
          ) : null}
          <span className="hidden sm:inline">{user.username ? `@${user.username}` : user.displayName}</span>
        </Link>
        <form action={signOutAction.bind(null, "local")}>
          <button type="submit" className="px-2.5 py-1 rounded border border-outline-variant bg-surface-container text-on-surface-variant hover:text-on-surface hover:border-primary/50 font-sans text-xs font-medium transition-colors">
            Sign out
          </button>
        </form>
      </div>
    </header>
  );
}

export function AppShell({ user, latestSnapshotId, isAdmin = false, children }: AppShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarPinned, setSidebarPinned] = useState(false);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const navItems = buildNavItems(latestSnapshotId, isAdmin);
  const homeHref = isAdmin ? "/admin" : "/repositories";
  const sidebarExpanded = sidebarPinned || sidebarHovered;

  useEffect(() => {
    try { if (window.localStorage.getItem("gituni:sidebar-open") === "1") setSidebarPinned(true); } catch { /* ignore */ }
  }, []);

  function toggleSidebarPin() {
    setSidebarPinned((prev) => {
      const next = !prev;
      if (!next) setSidebarHovered(false);
      try { window.localStorage.setItem("gituni:sidebar-open", next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  }

  return (
    <div className="min-h-screen flex bg-app-canvas text-on-surface">
      <CollapsibleSidebar pathname={pathname} homeHref={homeHref} items={navItems} expanded={sidebarExpanded} pinned={sidebarPinned} onHoverChange={setSidebarHovered} onTogglePin={toggleSidebarPin} />
      <div className="flex-1 flex flex-col min-w-0">
        <TopCommandBar user={user} pathname={pathname} isAdmin={isAdmin} homeHref={homeHref} mobileOpen={mobileOpen} sidebarExpanded={sidebarExpanded} onToggleMobile={() => setMobileOpen((p) => !p)} />
        {mobileOpen ? (
          <nav aria-label="Mobile navigation" className="md:hidden bg-header text-on-header border-b border-outline-variant px-4 py-2.5 flex flex-wrap gap-1.5">
            {navItems.map(({ key, href, label, icon: Icon }) => (
              <Link key={key} href={href} onClick={() => setMobileOpen(false)} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded font-mono text-xs hover:bg-header-subtle">
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {label}
              </Link>
            ))}
          </nav>
        ) : null}
        <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-7 py-6">{children}</main>
      </div>
    </div>
  );
}
