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

function UserControls({ user }: { readonly user: AppShellUser }) {
  const initial = (user.displayName[0] ?? "U").toUpperCase();
  return (
    <div className="flex items-center gap-2">
      <ThemeToggle />
      {user.category ? (
        <span className="hidden lg:inline-flex items-center px-3 py-1 rounded-full bg-header-subtle text-on-header font-label text-label-md capitalize border border-outline-variant/40">
          {user.category}
        </span>
      ) : null}
      <Link
        href={user.username ? `/u/${user.username}` : "/settings/profile"}
        aria-label="View profile"
        className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-header-subtle text-on-header border border-outline-variant/40 hover:border-header-active transition-colors"
      >
        {user.avatarUrl ? (
          <img src={user.avatarUrl} alt={user.displayName} className="w-6 h-6 rounded-full object-cover" />
        ) : (
          <span className="w-6 h-6 rounded-full bg-header-active text-on-header-active flex items-center justify-center font-label text-label-md">{initial}</span>
        )}
        {user.username ? <span className="hidden sm:inline font-body text-body-md">@{user.username}</span> : null}
      </Link>
      <form action={signOutAction.bind(null, "local")}>
        <button type="submit" className="px-3.5 py-1.5 rounded bg-header-subtle text-on-header border border-outline-variant/60 font-label text-label-md hover:border-header-active hover:text-header-active transition-colors duration-state-change">
          Sign out
        </button>
      </form>
    </div>
  );
}

function DesktopNav({ pathname, items }: { readonly pathname: string; readonly items: readonly NavItem[] }) {
  return (
    <nav aria-label="Workspace navigation" className="hidden md:flex items-center gap-1">
      {items.map(({ key, href, label, icon: Icon, badge }) => {
        const active = isNavItemActive(key, pathname);
        return (
          <Link
            key={key}
            href={href}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded font-label text-label-lg transition-colors duration-state-change ${
              active
                ? "bg-header-active text-on-header-active shadow-btn-primary"
                : "text-on-header/85 hover:text-on-header hover:bg-header-subtle"
            }`}
          >
            <Icon className="w-4 h-4" aria-hidden="true" />
            <span>{label}</span>
            {badge ? (
              <span className={`px-2 py-0.5 rounded-full font-label text-label-sm tabular-nums ${active ? "bg-on-header-active/15 text-on-header-active" : "bg-header-active text-on-header-active"}`}>
                {badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ user, latestSnapshotId, children }: AppShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navItems = buildNavItems(latestSnapshotId);

  return (
    <div className="min-h-screen flex flex-col bg-app-canvas text-on-surface">
      <header className="sticky top-0 z-40 h-16 bg-header text-on-header border-b border-outline-variant shadow-header">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-5">
            <button type="button" aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"} onClick={() => setMobileOpen((p) => !p)} className="md:hidden p-2 rounded bg-header-subtle text-on-header">
              {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <Link href="/repositories" aria-label="GitUni home" className="flex items-center gap-2.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-header-active">
              <span className="w-9 h-9 rounded-md bg-header-active text-on-header-active flex items-center justify-center shadow-btn-primary">
                <GitBranch className="w-5 h-5" aria-hidden="true" />
              </span>
              <span className="font-headline text-title-lg text-on-header">GitUni</span>
            </Link>
            <DesktopNav pathname={pathname} items={navItems} />
          </div>
          <UserControls user={user} />
        </div>
      </header>
      {mobileOpen ? (
        <nav aria-label="Mobile navigation" className="md:hidden bg-header text-on-header border-b border-outline-variant px-4 py-3 flex flex-col gap-1 shadow-md">
          {navItems.map(({ key, href, label, icon: Icon }) => (
            <Link key={key} href={href} onClick={() => setMobileOpen(false)} className="flex items-center gap-2 px-3 py-2 rounded font-label text-label-lg hover:bg-header-subtle">
              <Icon className="w-4 h-4" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>
      ) : null}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-7">{children}</main>
    </div>
  );
}
