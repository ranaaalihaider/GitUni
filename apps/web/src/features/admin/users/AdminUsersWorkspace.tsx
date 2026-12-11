"use client";

import { useCallback, useState } from "react";
import { Search } from "lucide-react";
import type {
  AccountStatus,
  AdminPagedResult,
  AdminSetAccountStatusResult,
  AdminUserDetail,
  AdminUserListItem,
  AdminUserStats,
} from "@gituni/contracts";
import { Alert, Badge, Card } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import { UserDetailDrawer } from "./UserDetailDrawer";
import { UserStatusModal } from "./UserStatusModal";

export interface AdminUsersWorkspaceProps {
  readonly initialStats: AdminUserStats;
  readonly initialPage: AdminPagedResult<AdminUserListItem>;
  readonly currentAdminId: string;
}

interface FilterState {
  readonly search: string;
  readonly status: string;
  readonly category: string;
  readonly verified: string;
  readonly github: string;
  readonly sort: string;
  readonly page: number;
}

function StatsStrip({ stats }: { readonly stats: AdminUserStats }) {
  const tiles = [
    { label: "Total", value: stats.total },
    { label: "Active", value: stats.active },
    { label: "Disabled", value: stats.disabled },
    { label: "Unverified", value: stats.unverified },
    { label: "Admins", value: stats.admins },
    { label: "New 7d / 30d", value: `${stats.new_7d} / ${stats.new_30d}` },
  ];
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
      {tiles.map((t) => (
        <Card key={t.label} className="p-3">
          <div className="font-mono text-[10px] uppercase tracking-wider text-on-surface-variant">{t.label}</div>
          <div className="font-mono text-lg font-bold text-on-surface tabular-nums mt-0.5">{t.value}</div>
        </Card>
      ))}
    </div>
  );
}

function UsersFilterBar({ filters, busy, onChange, onApply }: { readonly filters: FilterState; readonly busy: boolean; readonly onChange: (next: Partial<FilterState>) => void; readonly onApply: () => void }) {
  return (
    <Card className="p-3.5 flex flex-wrap items-center gap-2.5">
      <div className="relative flex-1 min-w-[200px]">
        <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-2.5 top-2.5" aria-hidden="true" />
        <input type="search" aria-label="Search username, display name, or exact email" value={filters.search} onChange={(e) => onChange({ search: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") onApply(); }} placeholder="Search username, name, or exact email…" className="w-full h-9 pl-8 pr-2.5 rounded-lg border border-outline-variant bg-surface text-xs text-on-surface" />
      </div>
      <select aria-label="Account status" value={filters.status} onChange={(e) => onChange({ status: e.target.value })} className="h-9 px-2.5 rounded-lg border border-outline-variant bg-surface text-xs text-on-surface">
        <option value="">All statuses</option>
        <option value="active">Active</option>
        <option value="disabled">Disabled</option>
      </select>
      <select aria-label="Profile category" value={filters.category} onChange={(e) => onChange({ category: e.target.value })} className="h-9 px-2.5 rounded-lg border border-outline-variant bg-surface text-xs text-on-surface">
        <option value="">All categories</option>
        <option value="student">Student</option>
        <option value="developer">Developer</option>
        <option value="recruiter">Recruiter</option>
        <option value="none">Unset</option>
      </select>
      <select aria-label="Email verification" value={filters.verified} onChange={(e) => onChange({ verified: e.target.value })} className="h-9 px-2.5 rounded-lg border border-outline-variant bg-surface text-xs text-on-surface">
        <option value="">All emails</option>
        <option value="true">Verified</option>
        <option value="false">Unverified</option>
      </select>
      <select aria-label="Sort users" value={filters.sort} onChange={(e) => onChange({ sort: e.target.value })} className="h-9 px-2.5 rounded-lg border border-outline-variant bg-surface text-xs text-on-surface">
        <option value="created_at">Newest joined</option>
        <option value="last_sign_in_at">Last sign-in</option>
        <option value="username">Username</option>
        <option value="jobs_failed_30d">Failed jobs (30d)</option>
      </select>
      <Button size="sm" variant="primary" loading={busy} onClick={onApply}>Apply</Button>
    </Card>
  );
}

function UserRow({ u, onSelect }: { readonly u: AdminUserListItem; readonly onSelect: (u: AdminUserListItem) => void }) {
  return (
    <tr onClick={() => onSelect(u)} className="hover:bg-surface-container/75 cursor-pointer transition-colors">
      <td className="py-3 px-4">
        <div className="font-mono font-semibold text-on-surface">{u.username ? `@${u.username}` : u.id.slice(0, 8)}</div>
        {u.display_name ? <div className="text-on-surface-variant truncate max-w-[180px]">{u.display_name}</div> : null}
      </td>
      <td className="py-3 px-3">
        <div className="flex flex-wrap gap-1">
          <Badge tone={u.account_status === "active" ? "success" : "error"}>{u.account_status}</Badge>
          {u.is_admin ? <Badge tone="warning">Admin</Badge> : null}
          {!u.email_verified ? <Badge tone="warning">Unverified</Badge> : null}
          {!u.onboarding_completed && !u.is_admin ? <Badge tone="neutral">Onboarding</Badge> : null}
        </div>
      </td>
      <td className="py-3 px-3 capitalize text-on-surface-variant">{u.is_admin ? "System Admin" : (u.category ?? "—")}</td>
      <td className="py-3 px-3 font-mono text-on-surface-variant">{u.email_masked}</td>
      <td className="py-3 px-3 font-mono text-on-surface-variant">{u.github_status}</td>
      <td className="py-3 px-3 font-mono text-on-surface-variant"><div>{u.created_at.slice(0, 10)}</div><div className="text-[11px]">{u.last_sign_in_at?.slice(0, 10) ?? "never"}</div></td>
      <td className="py-3 px-3 font-mono text-right tabular-nums text-on-surface">{u.repo_count} / {u.jobs_total} / <span className={u.jobs_failed_30d > 0 ? "text-error font-semibold" : ""}>{u.jobs_failed_30d}</span></td>
    </tr>
  );
}

function UsersTable({ items, onSelect }: { readonly items: readonly AdminUserListItem[]; readonly onSelect: (u: AdminUserListItem) => void }) {
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-surface border-b border-outline-variant font-mono text-[11px] uppercase text-on-surface-variant">
              <th scope="col" className="py-2.5 px-4">User</th>
              <th scope="col" className="py-2.5 px-3">Status</th>
              <th scope="col" className="py-2.5 px-3">Category</th>
              <th scope="col" className="py-2.5 px-3">Email</th>
              <th scope="col" className="py-2.5 px-3">GitHub</th>
              <th scope="col" className="py-2.5 px-3">Joined / Last Sign-In</th>
              <th scope="col" className="py-2.5 px-3 text-right">Repos / Jobs / Fail 30d</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {items.length === 0 ? <tr><td colSpan={7} className="py-8 text-center text-on-surface-variant">No users match the active filters.</td></tr> : items.map((u) => <UserRow key={u.id} u={u} onSelect={onSelect} />)}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function useAdminUsersState(initialStats: AdminUserStats, initialPage: AdminPagedResult<AdminUserListItem>) {
  const [stats, setStats] = useState(initialStats);
  const [pageData, setPageData] = useState(initialPage);
  const [filters, setFilters] = useState<FilterState>({ search: "", status: "", category: "", verified: "", github: "", sort: "created_at", page: 1 });
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ readonly tone: "success" | "error" | "warning"; readonly text: string } | null>(null);
  const [selectedUser, setSelectedUser] = useState<AdminUserListItem | null>(null);
  const [drawerDetail, setDrawerDetail] = useState<AdminUserDetail | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [modalTarget, setModalTarget] = useState<AccountStatus | null>(null);
  const [authSyncFailed, setAuthSyncFailed] = useState(false);

  const loadPage = useCallback(async (next: FilterState) => {
    setBusy(true);
    try {
      const qs = new URLSearchParams({ sort: next.sort, dir: "desc", page: String(next.page), pageSize: "25" });
      if (next.search.trim()) qs.set("search", next.search.trim());
      if (next.status) qs.set("status", next.status);
      if (next.category) qs.set("category", next.category);
      if (next.verified) qs.set("verified", next.verified);
      if (next.github) qs.set("github", next.github);
      const [listRes, statsRes] = await Promise.all([fetch(`/api/admin/users?${qs.toString()}`), fetch("/api/admin/users/stats")]);
      if (listRes.ok) setPageData((await listRes.json()) as AdminPagedResult<AdminUserListItem>);
      if (statsRes.ok) setStats((await statsRes.json()) as AdminUserStats);
    } finally { setBusy(false); }
  }, []);

  const openDrawer = useCallback(async (u: AdminUserListItem) => {
    setSelectedUser(u); setDrawerDetail(null); setAuthSyncFailed(false); setDrawerLoading(true);
    try {
      const res = await fetch(`/api/admin/users/${u.id}`);
      if (res.ok) setDrawerDetail((await res.json()) as AdminUserDetail);
    } finally { setDrawerLoading(false); }
  }, []);

  return { stats, pageData, filters, setFilters, busy, banner, setBanner, selectedUser, setSelectedUser, drawerDetail, setDrawerDetail, drawerLoading, modalTarget, setModalTarget, authSyncFailed, setAuthSyncFailed, loadPage, openDrawer };
}

export function AdminUsersWorkspace({ initialStats, initialPage, currentAdminId }: AdminUsersWorkspaceProps) {
  const s = useAdminUsersState(initialStats, initialPage);

  async function handleStatusDone(res: AdminSetAccountStatusResult) {
    s.setModalTarget(null);
    const failedSync = res.authSync === "failed";
    s.setAuthSyncFailed(failedSync);
    s.setBanner({
      tone: failedSync ? "warning" : "success",
      text: res.changed
        ? `Account updated to ${res.current}${res.cancelled_jobs > 0 ? ` (${res.cancelled_jobs} pending job(s) cancelled)` : ""}${failedSync ? " — Auth ban sync failed; use Retry sync." : "."}`
        : "Account was already in that status.",
    });
    await s.loadPage(s.filters);
    if (s.selectedUser) await s.openDrawer({ ...s.selectedUser, account_status: res.current });
  }

  async function handleRetryAuthSync(userId: string) {
    const res = await fetch(`/api/admin/users/${userId}/auth-sync`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const body = (await res.json().catch(() => ({}))) as { authSync?: string };
    const ok = res.ok && body.authSync === "ok";
    s.setAuthSyncFailed(!ok);
    s.setBanner({ tone: ok ? "success" : "error", text: ok ? "Supabase Auth ban status synchronized." : "Auth sync retry failed." });
  }

  const totalPages = Math.max(1, Math.ceil(s.pageData.total / s.pageData.page_size));
  return (
    <div className="space-y-4">
      <div className="space-y-0.5">
        <h1 className="font-headline text-headline-md text-on-surface">Registered User Accounts</h1>
        <p className="text-body-sm text-on-surface-variant">Inspect operational account statuses and perform audited enable/disable actions.</p>
      </div>
      {s.banner ? <Alert tone={s.banner.tone}>{s.banner.text}</Alert> : null}
      <StatsStrip stats={s.stats} />
      <UsersFilterBar filters={s.filters} busy={s.busy} onChange={(patch) => s.setFilters((f) => ({ ...f, ...patch }))} onApply={() => { const next = { ...s.filters, page: 1 }; s.setFilters(next); void s.loadPage(next); }} />
      <UsersTable items={s.pageData.items} onSelect={(u) => { void s.openDrawer(u); }} />
      <div className="flex items-center justify-between font-mono text-xs text-on-surface-variant">
        <span>Showing {s.pageData.items.length} of {s.pageData.total} accounts (page {s.pageData.page} / {totalPages})</span>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" disabled={s.busy || s.filters.page <= 1} onClick={() => { const next = { ...s.filters, page: s.filters.page - 1 }; s.setFilters(next); void s.loadPage(next); }}>Previous</Button>
          <Button size="sm" variant="outline" disabled={s.busy || s.filters.page >= totalPages} onClick={() => { const next = { ...s.filters, page: s.filters.page + 1 }; s.setFilters(next); void s.loadPage(next); }}>Next</Button>
        </div>
      </div>
      {s.selectedUser ? <UserDetailDrawer detail={s.drawerDetail} loading={s.drawerLoading} currentAdminId={currentAdminId} authSyncFailed={s.authSyncFailed} onClose={() => { s.setSelectedUser(null); s.setDrawerDetail(null); }} onRequestStatusChange={s.setModalTarget} onRetryAuthSync={handleRetryAuthSync} /> : null}
      {s.selectedUser && s.modalTarget ? <UserStatusModal user={s.drawerDetail ?? s.selectedUser} targetStatus={s.modalTarget} onClose={() => s.setModalTarget(null)} onCompleted={(r) => { void handleStatusDone(r); }} /> : null}
    </div>
  );
}
