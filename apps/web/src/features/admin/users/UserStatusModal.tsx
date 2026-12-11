"use client";

import { useEffect, useState } from "react";
import { ShieldAlert, ShieldCheck, X } from "lucide-react";
import {
  ADMIN_REASON_CODES,
  type AccountStatus,
  type AdminReasonCode,
  type AdminSetAccountStatusResult,
  type AdminUserListItem,
} from "@gituni/contracts";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Primitives";
import { REASON_CODE_LABELS } from "@/lib/admin/masking";

export interface UserStatusModalProps {
  readonly user: AdminUserListItem;
  readonly targetStatus: AccountStatus;
  readonly onClose: () => void;
  readonly onCompleted: (res: AdminSetAccountStatusResult) => void;
}

function StatusModalFields(props: {
  readonly isDisable: boolean;
  readonly expectedConfirm: string;
  readonly reasonCode: AdminReasonCode;
  readonly reasonText: string;
  readonly confirmText: string;
  readonly error: string | null;
  readonly onReasonCode: (c: AdminReasonCode) => void;
  readonly onReasonText: (t: string) => void;
  readonly onConfirmText: (t: string) => void;
}) {
  const { isDisable, expectedConfirm, reasonCode, reasonText, confirmText, error } = props;
  return (
    <div className="p-5 space-y-4">
      <Alert tone={isDisable ? "warning" : "info"}>
        {isDisable
          ? `Disabling ${expectedConfirm} immediately blocks data access via RLS, redirects active sessions to /account-disabled, cancels pending analysis jobs as ACCOUNT_DISABLED, and writes an immutable audit entry.`
          : `Enabling ${expectedConfirm} restores platform access, lifts the Auth ban, and writes an immutable audit entry.`}
      </Alert>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <label className="block space-y-1 text-label-md text-on-surface">
        <span>Reason code</span>
        <select value={reasonCode} onChange={(e) => props.onReasonCode(e.target.value as AdminReasonCode)} className="w-full h-9 px-2.5 rounded-lg border border-outline-variant bg-surface text-body-sm text-on-surface">
          {ADMIN_REASON_CODES.map((c) => <option key={c} value={c}>{REASON_CODE_LABELS[c]}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-label-md text-on-surface">
        <span className="flex items-center justify-between">
          <span>Audit reason (10–500 characters)</span>
          <span className="font-mono text-xs text-on-surface-variant">{reasonText.trim().length}/500</span>
        </span>
        <textarea rows={3} value={reasonText} onChange={(e) => props.onReasonText(e.target.value)} maxLength={500} placeholder="Document why this account status is changing (stored in immutable audit log; never shown to the user)." className="w-full p-2.5 rounded-lg border border-outline-variant bg-surface text-body-sm text-on-surface" />
      </label>
      <label className="block space-y-1 text-label-md text-on-surface">
        <span>Type <code className="px-1.5 py-0.5 rounded bg-surface-container font-mono text-xs">{expectedConfirm}</code> to confirm</span>
        <input type="text" value={confirmText} onChange={(e) => props.onConfirmText(e.target.value)} autoComplete="off" className="w-full h-9 px-2.5 rounded-lg border border-outline-variant bg-surface font-mono text-xs text-on-surface" />
      </label>
    </div>
  );
}

export function UserStatusModal({ user, targetStatus, onClose, onCompleted }: UserStatusModalProps) {
  const isDisable = targetStatus === "disabled";
  const expectedConfirm = user.username ?? user.id.slice(0, 8);
  const [reasonCode, setReasonCode] = useState<AdminReasonCode>(isDisable ? "policy_violation" : "reinstated_after_review");
  const [reasonText, setReasonText] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const trimmedLen = reasonText.trim().length;
  const canSubmit = !busy && trimmedLen >= 10 && trimmedLen <= 500 && confirmText.trim() === expectedConfirm;

  async function handleSubmit() {
    if (!canSubmit) return;
    setBusy(true); setError(null);
    try {
      const res = await fetch(`/api/admin/users/${user.id}/status`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: targetStatus, reasonCode, reasonText: reasonText.trim() }) });
      const body = (await res.json().catch(() => ({}))) as AdminSetAccountStatusResult & { message?: string };
      if (!res.ok) setError(body.message ?? "Could not update account status.");
      else onCompleted(body);
    } catch { setError("Network error while updating account status."); }
    finally { setBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="status-modal-title">
      <div className="w-full max-w-lg rounded-xl border border-outline-variant bg-surface-container-lowest shadow-elevated overflow-hidden">
        <div className="px-5 py-3.5 border-b border-outline-variant flex items-center justify-between gap-2 bg-surface">
          <div className="flex items-center gap-2">
            {isDisable ? <ShieldAlert className="w-4 h-4 text-error" aria-hidden="true" /> : <ShieldCheck className="w-4 h-4 text-success" aria-hidden="true" />}
            <h2 id="status-modal-title" className="font-title text-title-md text-on-surface">{isDisable ? "Disable User Account" : "Enable User Account"}</h2>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close modal" className="p-1 rounded hover:bg-surface-container text-on-surface-variant"><X className="w-4 h-4" aria-hidden="true" /></button>
        </div>
        <StatusModalFields isDisable={isDisable} expectedConfirm={expectedConfirm} reasonCode={reasonCode} reasonText={reasonText} confirmText={confirmText} error={error} onReasonCode={setReasonCode} onReasonText={setReasonText} onConfirmText={setConfirmText} />
        <div className="px-5 py-3.5 border-t border-outline-variant bg-surface flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant={isDisable ? "danger" : "primary"} size="sm" loading={busy} disabled={!canSubmit} onClick={() => { void handleSubmit(); }}>{isDisable ? "Confirm Disable" : "Confirm Enable"}</Button>
        </div>
      </div>
    </div>
  );
}
