"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, FolderGit2, GitBranch, GitCompare, Menu, Network, Settings, Shapes, X } from "lucide-react";
import type { ProfileCategory } from "@gituni/contracts";
import { signOutAction } from "@/features/auth/actions";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

export interface AppShellUser {
  readonly displayName: string;
  readonly username: string | null;
  readonly category: ProfileCategory | null;
  readonly avatarUrl: string | null;
}

export interface AppShellProps {
  readonly user: AppShellUser;
  readonly latestSnapshotId?: string | null;
  readonly children: ReactNode;
}

interface NavItem {
  readonly key: string;
  readonly href: string;
  readonly label: string;
  readonly icon: typeof FolderGit2;
  readonly badge?: string;
}

function buildNavItems(latestSnapshotId: string | null | undefined): readonly NavItem[] {
  const graphHref = latestSnapshotId ? `/analyses/${latestSnapshotId}/graph` : "/repositories";
  const diagramsHref = latestSnapshotId ? `/analyses/${latestSnapshotId}/diagrams` : "/repositories";
  const wikiHref = latestSnapshotId ? `/analyses/${latestSnapshotId}/wiki` : "/repositories";
  return [
    { key: "repositories", href: "/repositories", label: "Repositories", icon: FolderGit2 },
    { key: "graph", href: graphHref, label: "Graph", icon: Network },
    { key: "diagrams", href: diagramsHref, label: "Diagrams", icon: Shapes, badge: "17" },
    { key: "wiki", href: wikiHref, label: "Wiki", icon: BookOpen },
    { key: "compare", href: "/compare", label: "Compare", icon: GitCompare },
    { key: "settings", href: "/settings/profile", label: "Settings", icon: Settings },
  ];
}

function isNavItemActive(key: string, pathname: string): boolean {
  if (key === "graph") return pathname.endsWith("/graph") || pathname.includes("/graph/");
  if (key === "diagrams") return pathname.endsWith("/diagrams") || pathname.includes("/diagrams/");
  if (key === "wiki") return pathname.endsWith("/wiki") || pathname.includes("/wiki/");
  if (key === "repositories") return pathname === "/repositories" || pathname.startsWith("/repositories/");
  if (key === "compare") return pathname === "/compare" || pathname.startsWith("/compare/");
  if (key === "settings") return pathname.startsWith("/settings");
  return false;
}

function resolveSectionLabel(pathname: string): string {
  if (pathname.includes("/diagrams")) return "diagrams";
  if (pathname.includes("/graph")) return "graph";
  if (pathname.includes("/findings")) return "findings";
  if (pathname.includes("/metrics")) return "metrics";
  if (pathname.includes("/wiki")) return "wiki";
  if (pathname.startsWith("/compare")) return "compare";
  if (pathname.startsWith("/settings")) return "settings";
  return "repositories";
}

function IconRail({ pathname, items }: { readonly pathname: string; readonly items: readonly NavItem[] }) {
  return (
    <aside aria-label="Primary rail" className="hidden md:flex w-14 shrink-0 bg-header border-r border-outline-variant py-4 flex-col items-center justify-between sticky top-0 h-screen">
      <div className="flex flex-col items-center gap-5">
        <Link href="/repositories" title="GitUni Home" aria-label="GitUni home" className="w-9 h-9 rounded-md flex items-center justify-center text-header-active hover:bg-header-subtle transition-colors">
          <GitBranch className="w-5 h-5" aria-hidden="true" />
        </Link>
        <nav aria-label="Workspace rail" className="flex flex-col items-center gap-2.5">
          {items.map(({ key, href, label, icon: Icon }) => {
            const active = isNavItemActive(key, pathname);
            return (
              <Link
                key={key}
                href={href}
                title={label}
                aria-label={label}
                className={`w-9 h-9 rounded-md flex items-center justify-center transition-all duration-state-change ${
                  active
                    ? "bg-header-active text-on-header-active shadow-btn-primary"
                    : "text-on-header/65 hover:text-on-header hover:bg-header-subtle"
                }`}
              >
                <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
              </Link>
            );
          })}
        </nav>
      </div>
      <span className="font-mono text-[10px] text-on-header/50 select-none">v2</span>
    </aside>
  );
}

function TopCommandBar({ user, pathname, mobileOpen, onToggleMobile }: { readonly user: AppShellUser; readonly pathname: string; readonly mobileOpen: boolean; readonly onToggleMobile: () => void }) {
  const section = resolveSectionLabel(pathname);
  return (
    <header className="sticky top-0 z-40 h-12 border-b border-outline-variant bg-surface-container-lowest px-4 sm:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-2.5 font-mono text-xs min-w-0">
        <button type="button" aria-label={mobileOpen ? "Close menu" : "Open menu"} onClick={onToggleMobile} className="md:hidden p-1.5 rounded border border-outline-variant bg-surface-container text-on-surface">
          {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
        </button>
        <Link href="/repositories" className="text-on-surface font-bold hover:text-primary transition-colors">gituni</Link>
        <span className="text-on-surface-variant">/</span>
        <span className="text-primary font-semibold truncate">{section}</span>
      </div>
      <div className="flex items-center gap-2.5 font-mono text-xs shrink-0">
        <ThemeToggle />
        {user.category ? (
          <span className="hidden lg:inline-flex px-2 py-0.5 rounded bg-secondary-container text-on-secondary-container border border-secondary/35 font-semibold capitalize">
            {user.category}
          </span>
        ) : null}
        <Link href={user.username ? `/u/${user.username}` : "/settings/profile"} className="hidden sm:inline text-on-surface font-medium hover:text-primary transition-colors">
          {user.username ? `@${user.username}` : user.displayName}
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

export function AppShell({ user, latestSnapshotId, children }: AppShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navItems = buildNavItems(latestSnapshotId);

  return (
    <div className="min-h-screen flex bg-app-canvas text-on-surface">
      <IconRail pathname={pathname} items={navItems} />
      <div className="flex-1 flex flex-col min-w-0">
        <TopCommandBar user={user} pathname={pathname} mobileOpen={mobileOpen} onToggleMobile={() => setMobileOpen((p) => !p)} />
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
