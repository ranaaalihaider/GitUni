"use client";

import { useCallback, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, Download, ShieldAlert, ShieldCheck } from "lucide-react";
import type { AdminAction, AdminAuditItem, AdminAuditVerifyResult, AdminPagedResult } from "@gituni/contracts";
import { Alert, Badge, Card } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";

const AUDIT_ACTIONS: readonly AdminAction[] = [
  "user_disabled",
  "user_enabled",
  "user_email_revealed",
  "job_diagnostic_viewed",
  "diagnostic_guard_triggered",
  "audit_exported",
  "admin_role_granted",
  "admin_role_revoked",
  "auth_sync_retried",
];

function AuditRow({ item }: { readonly item: AdminAuditItem }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <tr onClick={() => setOpen((o) => !o)} className="hover:bg-surface-container/75 cursor-pointer transition-colors">
        <td className="py-2.5 px-4 font-mono text-on-surface-variant">
          <span className="inline-flex items-center gap-1">
            {open ? <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />}
            #{item.seq}
          </span>
        </td>
        <td className="py-2.5 px-3 font-mono text-on-surface-variant">{item.created_at.slice(0, 19).replace("T", " ")}</td>
        <td className="py-2.5 px-3 font-mono font-semibold text-on-surface">{item.actor_label}</td>
        <td className="py-2.5 px-3"><Badge tone={item.action === "user_disabled" || item.action === "diagnostic_guard_triggered" ? "warning" : "secondary"}>{item.action}</Badge></td>
        <td className="py-2.5 px-3 font-mono text-on-surface">{item.target_label ?? item.target_type}</td>
        <td className="py-2.5 px-3 text-on-surface-variant truncate max-w-[260px]">{item.reason_code ?? "—"}</td>
        <td className="py-2.5 px-3"><Badge tone="neutral">{item.source}</Badge></td>
      </tr>
      {open ? (
        <tr className="bg-surface/80">
          <td colSpan={7} className="px-6 py-3 space-y-2 text-xs">
            {item.reason_text ? <p className="text-on-surface"><strong>Reason:</strong> {item.reason_text}</p> : null}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 font-mono text-[11px]">
              <pre className="p-2 rounded border border-outline-variant bg-surface-container-lowest overflow-x-auto">before: {JSON.stringify(item.before_state)}</pre>
              <pre className="p-2 rounded border border-outline-variant bg-surface-container-lowest overflow-x-auto">after: {JSON.stringify(item.after_state)}</pre>
              <pre className="p-2 rounded border border-outline-variant bg-surface-container-lowest overflow-x-auto">meta: {JSON.stringify(item.meta)}</pre>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function AuditHeader({ exportQs, verifyBusy, onVerify }: { readonly exportQs: string; readonly verifyBusy: boolean; readonly onVerify: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="font-headline text-headline-md text-on-surface">Administrative Audit Log</h1>
        <p className="text-body-sm text-on-surface-variant">Append-only, hash-chained ledger of every administrative action and sensitive read.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" loading={verifyBusy} onClick={onVerify}>
          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />Verify hash chain
        </Button>
        <a href={`/api/admin/audit/export${exportQs}`} className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-outline-variant bg-surface-container-lowest font-mono text-xs font-semibold text-on-surface hover:bg-surface-container transition-colors">
          <Download className="w-3.5 h-3.5" aria-hidden="true" />Export CSV
        </a>
      </div>
    </div>
  );
}

function AuditTable({ items }: { readonly items: readonly AdminAuditItem[] }) {
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-surface border-b border-outline-variant font-mono text-[11px] uppercase text-on-surface-variant">
              <th scope="col" className="py-2.5 px-4">Seq</th>
              <th scope="col" className="py-2.5 px-3">Timestamp (UTC)</th>
              <th scope="col" className="py-2.5 px-3">Actor</th>
              <th scope="col" className="py-2.5 px-3">Action</th>
              <th scope="col" className="py-2.5 px-3">Target</th>
              <th scope="col" className="py-2.5 px-3">Reason</th>
              <th scope="col" className="py-2.5 px-3">Source</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {items.length === 0 ? (
              <tr><td colSpan={7} className="py-8 text-center text-on-surface-variant">No audit entries match the active filters.</td></tr>
            ) : items.map((item) => <AuditRow key={item.id} item={item} />)}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function VerifyBanner({ result }: { readonly result: AdminAuditVerifyResult | null }) {
  if (!result) return null;
  return (
    <Alert tone={result.ok ? "success" : "error"}>
      <span className="inline-flex items-center gap-1.5">
        {result.ok ? <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> : <ShieldAlert className="w-4 h-4" aria-hidden="true" />}
        {result.ok ? `Hash chain verified intact across ${result.checked} audit row(s).` : `Hash chain integrity mismatch detected at sequence #${result.first_bad_seq}.`}
      </span>
    </Alert>
  );
}

export function AdminAuditWorkspace({ initialPage }: { readonly initialPage: AdminPagedResult<AdminAuditItem> }) {
  const [pageData, setPageData] = useState(initialPage);
  const [actionFilter, setActionFilter] = useState("");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyResult, setVerifyResult] = useState<AdminAuditVerifyResult | null>(null);

  const loadAudit = useCallback(async (nextAction: string, nextPage: number) => {
    setBusy(true);
    try {
      const qs = new URLSearchParams({ page: String(nextPage), pageSize: "25" });
      if (nextAction) qs.set("action", nextAction);
      const res = await fetch(`/api/admin/audit?${qs.toString()}`);
      if (res.ok) setPageData((await res.json()) as AdminPagedResult<AdminAuditItem>);
    } finally { setBusy(false); }
  }, []);

  async function handleVerifyChain() {
    setVerifyBusy(true);
    try {
      const res = await fetch("/api/admin/audit/verify");
      if (res.ok) setVerifyResult((await res.json()) as AdminAuditVerifyResult);
    } finally { setVerifyBusy(false); }
  }

  const exportQs = actionFilter ? `?action=${encodeURIComponent(actionFilter)}` : "";
  const totalPages = Math.max(1, Math.ceil(pageData.total / pageData.page_size));
  return (
    <div className="space-y-4">
      <AuditHeader exportQs={exportQs} verifyBusy={verifyBusy} onVerify={() => { void handleVerifyChain(); }} />
      <VerifyBanner result={verifyResult} />
      <Card className="p-3.5 flex flex-wrap items-center gap-2.5">
        <select aria-label="Filter audit action" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} className="h-9 px-2.5 rounded-lg border border-outline-variant bg-surface text-xs text-on-surface">
          <option value="">All actions</option>
          {AUDIT_ACTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <Button size="sm" variant="primary" loading={busy} onClick={() => { setPage(1); void loadAudit(actionFilter, 1); }}>Apply</Button>
      </Card>
      <AuditTable items={pageData.items} />
      <div className="flex items-center justify-between font-mono text-xs text-on-surface-variant">
        <span>Showing {pageData.items.length} of {pageData.total} entries (page {pageData.page} / {totalPages})</span>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" disabled={busy || page <= 1} onClick={() => { const n = page - 1; setPage(n); void loadAudit(actionFilter, n); }}>Previous</Button>
          <Button size="sm" variant="outline" disabled={busy || page >= totalPages} onClick={() => { const n = page + 1; setPage(n); void loadAudit(actionFilter, n); }}>Next</Button>
        </div>
      </div>
    </div>
  );
}
