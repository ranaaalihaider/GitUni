"use client";

import { useState } from "react";
import { Eye, RefreshCw, ShieldAlert, ShieldCheck, X } from "lucide-react";
import type { AccountStatus, AdminUserDetail } from "@gituni/contracts";
import { Alert, Badge } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";

export interface UserDetailDrawerProps {
  readonly detail: AdminUserDetail | null;
  readonly loading: boolean;
  readonly currentAdminId: string;
  readonly authSyncFailed: boolean;
  readonly onClose: () => void;
  readonly onRequestStatusChange: (targetStatus: AccountStatus) => void;
  readonly onRetryAuthSync: (userId: string) => Promise<void>;
}

function DrawerIdentityCard(props: { readonly detail: AdminUserDetail; readonly revealedEmail: string | null; readonly revealBusy: boolean; readonly revealError: string | null; readonly onRevealEmail: () => void }) {
  const { detail, revealedEmail, revealBusy, revealError, onRevealEmail } = props;
  return (
    <div className="rounded-lg border border-outline-variant bg-surface p-3.5 space-y-2 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={detail.account_status === "active" ? "success" : "error"}>{detail.account_status}</Badge>
        {detail.is_admin ? <Badge tone="warning">System Admin</Badge> : null}
        {!detail.email_verified ? <Badge tone="warning">Unverified email</Badge> : null}
        {!detail.onboarding_completed ? <Badge tone="neutral">Onboarding incomplete</Badge> : null}
      </div>
      <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-on-surface-variant">
        <div><span className="block text-[10px] uppercase">User ID</span><span className="text-on-surface">{detail.id.slice(0, 12)}…</span></div>
        <div><span className="block text-[10px] uppercase">Category</span><span className="text-on-surface capitalize">{detail.category ?? "none"}</span></div>
        <div><span className="block text-[10px] uppercase">GitHub</span><span className="text-on-surface">{detail.github_status}{detail.private_access_granted ? " (+private)" : ""}</span></div>
        <div><span className="block text-[10px] uppercase">Status since</span><span className="text-on-surface">{detail.status_changed_at?.slice(0, 16).replace("T", " ") ?? "initial"}</span></div>
      </div>
      <div className="pt-2 border-t border-outline-variant/60 flex items-center justify-between gap-2">
        <span className="font-mono text-xs text-on-surface truncate">{revealedEmail ?? detail.email_masked}</span>
        {!revealedEmail ? (
          <Button size="sm" variant="outline" loading={revealBusy} onClick={onRevealEmail}>
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />Reveal (audited)
          </Button>
        ) : null}
      </div>
      {revealError ? <p className="text-error text-xs">{revealError}</p> : null}
    </div>
  );
}

function DrawerActivityLists({ detail }: { readonly detail: AdminUserDetail }) {
  return (
    <>
      <div className="grid grid-cols-4 gap-2 text-center font-mono">
        {(["pending", "processing", "completed", "failed"] as const).map((k) => (
          <div key={k} className="rounded-lg border border-outline-variant bg-surface p-2">
            <div className="text-sm font-bold text-on-surface">{detail.job_counts[k]}</div>
            <div className="text-[10px] uppercase text-on-surface-variant">{k}</div>
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-on-surface-variant">Recent Auth Events (no IP)</h3>
        {detail.recent_auth_events.length === 0 ? <p className="text-xs text-on-surface-variant">No auth events recorded.</p> : (
          <ul className="divide-y divide-outline-variant rounded-lg border border-outline-variant bg-surface text-xs">
            {detail.recent_auth_events.slice(0, 10).map((ev, i) => (
              <li key={`${ev.created_at}-${i}`} className="px-3 py-1.5 flex items-center justify-between gap-2 font-mono">
                <span className="text-on-surface">{ev.event}</span>
                <span className="text-on-surface-variant">{ev.user_agent_family ?? "—"} · {ev.created_at.slice(0, 16).replace("T", " ")}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="space-y-2">
        <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-on-surface-variant">Admin Actions on Account</h3>
        {detail.admin_actions.length === 0 ? <p className="text-xs text-on-surface-variant">No administrative actions recorded.</p> : (
          <ul className="divide-y divide-outline-variant rounded-lg border border-outline-variant bg-surface text-xs">
            {detail.admin_actions.slice(0, 10).map((a) => (
              <li key={a.id} className="px-3 py-2 space-y-0.5">
                <div className="flex items-center justify-between font-mono"><span className="font-semibold text-primary">{a.action}</span><span className="text-on-surface-variant">{a.created_at.slice(0, 16).replace("T", " ")}</span></div>
                <p className="text-on-surface-variant">By {a.actor_label}{a.reason_code ? ` · ${a.reason_code}` : ""}</p>
                {a.reason_text ? <p className="text-on-surface">{a.reason_text}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function DrawerFooter({ detail, currentAdminId, onClose, onRequestStatusChange }: { readonly detail: AdminUserDetail; readonly currentAdminId: string; readonly onClose: () => void; readonly onRequestStatusChange: (s: AccountStatus) => void }) {
  const canModify = detail.id !== currentAdminId && !detail.is_admin;
  const nextStatus: AccountStatus = detail.account_status === "active" ? "disabled" : "active";
  return (
    <div className="px-5 py-3.5 border-t border-outline-variant bg-surface flex items-center justify-between gap-3">
      {canModify ? (
        <Button variant={nextStatus === "disabled" ? "danger" : "primary"} size="sm" onClick={() => onRequestStatusChange(nextStatus)}>
          {nextStatus === "disabled" ? <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" /> : <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />}
          {nextStatus === "disabled" ? "Disable account" : "Enable account"}
        </Button>
      ) : (
        <span className="font-mono text-xs text-on-surface-variant">
          {detail.id === currentAdminId ? "Self-modification blocked" : "System Admin accounts are protected"}
        </span>
      )}
      <Button variant="outline" size="sm" onClick={onClose}>Close</Button>
    </div>
  );
}

export function UserDetailDrawer(props: UserDetailDrawerProps) {
  const { detail, loading, currentAdminId, authSyncFailed, onClose, onRequestStatusChange, onRetryAuthSync } = props;
  const [revealedEmail, setRevealedEmail] = useState<string | null>(null);
  const [revealBusy, setRevealBusy] = useState(false);
  const [revealError, setRevealError] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);

  async function handleReveal() {
    if (!detail) return;
    setRevealBusy(true); setRevealError(null);
    try {
      const res = await fetch(`/api/admin/users/${detail.id}/reveal-email`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const body = (await res.json().catch(() => ({}))) as { email?: string; message?: string };
      if (!res.ok || !body.email) setRevealError(body.message ?? "Could not reveal email.");
      else setRevealedEmail(body.email);
    } catch { setRevealError("Network error revealing email."); }
    finally { setRevealBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/40" role="dialog" aria-modal="true" aria-label="User account detail">
      <div className="w-full max-w-lg h-full bg-surface-container-lowest border-l border-outline-variant shadow-elevated flex flex-col">
        <div className="px-5 py-3.5 border-b border-outline-variant flex items-center justify-between gap-2 bg-surface">
          <div className="min-w-0">
            <h2 className="font-title text-title-md text-on-surface truncate">{detail ? (detail.username ? `@${detail.username}` : detail.display_name ?? detail.id.slice(0, 8)) : "Loading user…"}</h2>
            {detail?.display_name ? <p className="text-xs text-on-surface-variant truncate">{detail.display_name}</p> : null}
          </div>
          <button type="button" onClick={onClose} aria-label="Close drawer" className="p-1.5 rounded hover:bg-surface-container text-on-surface-variant"><X className="w-4 h-4" aria-hidden="true" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {authSyncFailed && detail ? (
            <Alert tone="warning">
              <div className="flex items-center justify-between gap-2">
                <span>DB status saved, but Supabase Auth ban sync failed.</span>
                <Button size="sm" variant="outline" loading={syncBusy} onClick={async () => { setSyncBusy(true); await onRetryAuthSync(detail.id); setSyncBusy(false); }}><RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />Retry sync</Button>
              </div>
            </Alert>
          ) : null}
          {loading || !detail ? <p className="font-mono text-xs text-on-surface-variant">Loading operational account details…</p> : (
            <><DrawerIdentityCard detail={detail} revealedEmail={revealedEmail} revealBusy={revealBusy} revealError={revealError} onRevealEmail={() => { void handleReveal(); }} /><DrawerActivityLists detail={detail} /></>
          )}
        </div>
        {detail ? <DrawerFooter detail={detail} currentAdminId={currentAdminId} onClose={onClose} onRequestStatusChange={onRequestStatusChange} /> : null}
      </div>
    </div>
  );
}
