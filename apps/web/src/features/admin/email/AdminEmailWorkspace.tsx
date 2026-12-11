"use client";

import { useState } from "react";
import { CheckCircle2, KeyRound, Mail, Send, ShieldCheck, XCircle } from "lucide-react";
import type { AdminEmailSettingsPublic } from "@gituni/contracts";
import { Alert, Badge, Card } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";

interface EmailFormState {
  readonly enabled: boolean;
  readonly sender_name: string;
  readonly smtp_user: string;
  readonly smtp_password: string;
  readonly provider: "gmail" | "smtp";
  readonly smtp_host: string;
  readonly smtp_port: number;
  readonly smtp_secure: boolean;
}

function GmailSetupGuideCard({ configured, enabled, lastStatus, lastTestedAt, lastError }: { readonly configured: boolean; readonly enabled: boolean; readonly lastStatus: "ok" | "error" | null; readonly lastTestedAt: string | null; readonly lastError: string | null }) {
  return (
    <Card className="p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-primary" aria-hidden="true" />
          <h2 className="font-title text-title-md text-on-surface">Gmail App Password Setup</h2>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge tone={configured && enabled ? "success" : configured ? "warning" : "neutral"}>
            {configured && enabled ? "Active" : configured ? "Saved (Paused)" : "Not Configured"}
          </Badge>
          {lastStatus === "ok" ? <Badge tone="success"><CheckCircle2 className="w-3 h-3" aria-hidden="true" />Verified</Badge> : null}
          {lastStatus === "error" ? <Badge tone="error"><XCircle className="w-3 h-3" aria-hidden="true" />Last Test Failed</Badge> : null}
        </div>
      </div>
      <ol className="list-decimal list-inside space-y-1.5 text-xs text-on-surface-variant leading-relaxed">
        <li>Enable <strong>2-Step Verification</strong> on the Gmail account you want GitUni to send alerts from.</li>
        <li>Open <strong>Google Account → Security → App passwords</strong> (<span className="font-mono">myaccount.google.com/apppasswords</span>) and generate an App Password named <strong>GitUni</strong>.</li>
        <li>Paste the <strong>16-character App Password</strong> below. It is encrypted with AES-256-GCM before being stored and is never exposed back to the browser.</li>
      </ol>
      {lastTestedAt ? (
        <p className="font-mono text-[11px] text-on-surface-variant">
          Last test: {lastTestedAt.slice(0, 19).replace("T", " ")} UTC{lastError ? ` · ${lastError}` : ""}
        </p>
      ) : null}
    </Card>
  );
}

function CredentialsFormCard(props: {
  readonly form: EmailFormState;
  readonly hasPassword: boolean;
  readonly passwordHint: string | null;
  readonly saving: boolean;
  readonly onChange: (patch: Partial<EmailFormState>) => void;
  readonly onSave: () => void;
}) {
  const { form, hasPassword, passwordHint, saving, onChange, onSave } = props;
  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant pb-3">
        <div className="flex items-center gap-2">
          <Mail className="w-4 h-4 text-primary" aria-hidden="true" />
          <h2 className="font-title text-title-md text-on-surface">Gmail SMTP Credentials</h2>
        </div>
        <label className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-on-surface cursor-pointer">
          <input type="checkbox" checked={form.enabled} onChange={(e) => onChange({ enabled: e.target.checked })} className="w-4 h-4 accent-primary" />
          Enable automated repository emails
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="space-y-1 block">
          <span className="font-mono text-[11px] uppercase tracking-wider text-on-surface-variant">Sender Display Name</span>
          <input type="text" value={form.sender_name} onChange={(e) => onChange({ sender_name: e.target.value })} placeholder="GitUni Alerts" className="w-full h-10 px-3 rounded-lg border border-outline-variant bg-surface text-sm text-on-surface" />
        </label>
        <label className="space-y-1 block">
          <span className="font-mono text-[11px] uppercase tracking-wider text-on-surface-variant">Gmail Address</span>
          <input type="email" value={form.smtp_user} onChange={(e) => onChange({ smtp_user: e.target.value })} placeholder="your-alerts@gmail.com" className="w-full h-10 px-3 rounded-lg border border-outline-variant bg-surface font-mono text-sm text-on-surface" />
        </label>
        <label className="space-y-1 block sm:col-span-2">
          <span className="font-mono text-[11px] uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            Gmail App Password {hasPassword ? <span className="text-success font-semibold">(Saved: {passwordHint ?? "••••••••"})</span> : null}
          </span>
          <input type="password" autoComplete="new-password" value={form.smtp_password} onChange={(e) => onChange({ smtp_password: e.target.value })} placeholder={hasPassword ? "Leave blank to keep existing saved App Password" : "xxxx xxxx xxxx xxxx"} className="w-full h-10 px-3 rounded-lg border border-outline-variant bg-surface font-mono text-sm text-on-surface" />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline-variant">
        <span className="font-mono text-[11px] text-on-surface-variant">Server: smtp.gmail.com · Port 465 (SSL/TLS) · AES-256-GCM encrypted at rest</span>
        <Button variant="primary" loading={saving} onClick={onSave}>Save Gmail Settings</Button>
      </div>
    </Card>
  );
}

function DeliveryHistoryCard({ rows }: { readonly rows: AdminEmailSettingsPublic["recent_deliveries"] }) {
  return (
    <Card className="overflow-hidden">
      <div className="px-5 py-3 border-b border-outline-variant bg-surface flex items-center justify-between">
        <h2 className="font-title text-title-md text-on-surface">Recent Outgoing Alert Deliveries ({rows.length})</h2>
        <span className="font-mono text-[11px] text-on-surface-variant">Private repo names &amp; recipient emails masked</span>
      </div>
      {rows.length === 0 ? (
        <p className="p-6 text-xs text-on-surface-variant">No repository alert emails have been dispatched yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-surface border-b border-outline-variant font-mono text-[11px] uppercase text-on-surface-variant">
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-3">Repository</th>
                <th className="py-2.5 px-3">Recipient</th>
                <th className="py-2.5 px-3">Triggers</th>
                <th className="py-2.5 px-3">Sent At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 px-4">
                    <Badge tone={r.status === "sent" ? "success" : "error"}>{r.status}{r.is_test ? " · test" : ""}</Badge>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-on-surface">
                    {r.repo_label}{r.commit_short ? ` · ${r.branch ?? "main"}@${r.commit_short}` : ""}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-on-surface-variant">
                    {r.recipient_role} · {r.recipient_email_masked}
                  </td>
                  <td className="py-2.5 px-3 text-on-surface-variant max-w-xs truncate">{r.triggered_rules.join(", ") || "—"}</td>
                  <td className="py-2.5 px-3 font-mono text-on-surface-variant">{r.sent_at.slice(0, 19).replace("T", " ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function useAdminEmailState(initialSettings: AdminEmailSettingsPublic) {
  const [settings, setSettings] = useState(initialSettings);
  const [form, setForm] = useState<EmailFormState>({
    enabled: Boolean(initialSettings.enabled), sender_name: initialSettings.sender_name || "GitUni Alerts",
    smtp_user: initialSettings.smtp_user ?? "", smtp_password: "", provider: initialSettings.provider === "smtp" ? "smtp" : "gmail",
    smtp_host: initialSettings.smtp_host || "smtp.gmail.com", smtp_port: initialSettings.smtp_port || 465, smtp_secure: initialSettings.smtp_secure ?? true,
  });
  const [testEmail, setTestEmail] = useState(initialSettings.smtp_user ?? "");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [banner, setBanner] = useState<{ readonly tone: "success" | "error"; readonly text: string } | null>(null);

  async function handleSave() {
    setSaving(true);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/email", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const body = (await res.json()) as AdminEmailSettingsPublic & { readonly message?: string };
      if (!res.ok) { setBanner({ tone: "error", text: body.message ?? "Could not save Gmail settings." }); return; }
      setSettings(body);
      setForm((prev) => ({ ...prev, smtp_password: "" }));
      if (!testEmail) setTestEmail(body.smtp_user);
      setBanner({ tone: "success", text: "Gmail SMTP credentials encrypted and saved. Run a test below to verify delivery." });
    } finally { setSaving(false); }
  }

  async function handleTest() {
    setTesting(true);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/email/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(testEmail.trim() ? { to_email: testEmail.trim() } : {}) });
      const body = (await res.json()) as { readonly message?: string };
      setBanner({ tone: res.ok ? "success" : "error", text: body.message ?? (res.ok ? "Test email sent." : "SMTP test failed.") });
      const ref = await fetch("/api/admin/email", { cache: "no-store" });
      if (ref.ok) setSettings((await ref.json()) as AdminEmailSettingsPublic);
    } finally { setTesting(false); }
  }

  return { settings, form, setForm, testEmail, setTestEmail, saving, testing, banner, handleSave, handleTest };
}

export function AdminEmailWorkspace({ initialSettings }: { readonly initialSettings: AdminEmailSettingsPublic }) {
  const s = useAdminEmailState(initialSettings);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-headline text-headline-md text-on-surface">Email &amp; Gmail SMTP Configuration</h1>
        <p className="text-body-sm text-on-surface-variant">
          Configure the platform Gmail account used to deliver automated repository alert emails and formatted PDF scorecards to team leads and managers.
        </p>
      </div>
      {s.banner ? <Alert tone={s.banner.tone}>{s.banner.text}</Alert> : null}
      <GmailSetupGuideCard configured={s.settings.configured} enabled={s.settings.enabled} lastStatus={s.settings.last_test_status} lastTestedAt={s.settings.last_tested_at} lastError={s.settings.last_test_error} />
      <CredentialsFormCard form={s.form} hasPassword={s.settings.has_password} passwordHint={s.settings.password_hint} saving={s.saving} onChange={(p) => s.setForm((prev) => ({ ...prev, ...p }))} onSave={() => void s.handleSave()} />
      <Card className="p-5 flex flex-wrap items-end gap-3">
        <label className="flex-1 min-w-[240px] space-y-1">
          <span className="font-mono text-[11px] uppercase tracking-wider text-on-surface-variant">Test Recipient Email</span>
          <input type="email" value={s.testEmail} onChange={(e) => s.setTestEmail(e.target.value)} placeholder="recipient@gmail.com" className="w-full h-10 px-3 rounded-lg border border-outline-variant bg-surface font-mono text-sm text-on-surface" />
        </label>
        <Button variant="outline" loading={s.testing} disabled={!s.settings.configured} onClick={() => void s.handleTest()}>
          <Send className="w-4 h-4" aria-hidden="true" />Test Gmail Connection
        </Button>
      </Card>
      <DeliveryHistoryCard rows={s.settings.recent_deliveries} />
    </div>
  );
}
