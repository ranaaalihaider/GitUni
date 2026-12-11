"use client";

import { useEffect, useState } from "react";
import { BellRing, CheckCircle2, FileText, Mail, Send, Settings, X } from "lucide-react";
import {
  defaultRepoNotificationSettings,
  RECIPIENT_ROLE_PRESETS,
  type RepoNotificationLogItem,
  type RepoNotificationSettings,
} from "@gituni/contracts";
import { Alert, Badge } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";

export interface RepoNotificationSettingsModalProps {
  readonly repositoryId: string;
  readonly repositoryFullName: string;
  readonly onClose: () => void;
  readonly onSaved?: (enabled: boolean) => void;
}

interface ApiGetResponse {
  readonly smtpConfigured: boolean;
  readonly settings: RepoNotificationSettings;
  readonly logs: readonly RepoNotificationLogItem[];
}

function CheckpointRow(props: {
  readonly checked: boolean;
  readonly label: string;
  readonly description: string;
  readonly tone?: "danger" | "success" | "neutral";
  readonly onChange: (checked: boolean) => void;
  readonly threshold?: { readonly value: number; readonly onChange: (v: number) => void };
}) {
  const toneBorder =
    props.checked && props.tone === "danger"
      ? "border-error/45 bg-error-container/35"
      : props.checked && props.tone === "success"
        ? "border-success/45 bg-success-container/35"
        : props.checked
          ? "border-primary/45 bg-primary/5"
          : "border-outline-variant bg-surface";

  return (
    <div className={`p-3 rounded-lg border transition-colors flex items-start justify-between gap-3 ${toneBorder}`}>
      <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
        <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} className="mt-0.5 w-4 h-4 accent-primary shrink-0" />
        <span className="min-w-0">
          <span className="block text-xs font-semibold text-on-surface">{props.label}</span>
          <span className="block text-[11px] text-on-surface-variant">{props.description}</span>
        </span>
      </label>
      {props.threshold ? (
        <div className="flex items-center gap-1 shrink-0">
          <input
            type="number"
            min={1}
            max={100}
            aria-label={`${props.label} score threshold`}
            value={props.threshold.value}
            onChange={(e) => props.threshold?.onChange(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
            className="w-16 h-8 px-2 rounded border border-outline-variant bg-surface-container-lowest font-mono text-xs text-center text-on-surface"
          />
          <span className="font-mono text-[11px] text-on-surface-variant">/100</span>
        </div>
      ) : null}
    </div>
  );
}

function RecipientSection({ form, onChange }: { readonly form: RepoNotificationSettings; readonly onChange: (p: Partial<RepoNotificationSettings>) => void }) {
  return (
    <div className="space-y-3">
      <h3 className="font-mono text-[11px] uppercase tracking-wider text-on-surface-variant font-bold">Recipient / Repository Leader</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="space-y-1 block">
          <span className="text-xs font-medium text-on-surface">Leader / Manager Name</span>
          <input type="text" value={form.recipient_name} onChange={(e) => onChange({ recipient_name: e.target.value })} placeholder="e.g., Ahmad Ali" className="w-full h-9 px-3 rounded-lg border border-outline-variant bg-surface text-xs text-on-surface" />
        </label>
        <label className="space-y-1 block">
          <span className="text-xs font-medium text-on-surface">Role / Title</span>
          <input type="text" value={form.recipient_role} onChange={(e) => onChange({ recipient_role: e.target.value })} placeholder="e.g., Team Lead, Manager" className="w-full h-9 px-3 rounded-lg border border-outline-variant bg-surface text-xs text-on-surface" />
        </label>
        <div className="sm:col-span-2 flex flex-wrap gap-1.5">
          {RECIPIENT_ROLE_PRESETS.map((role) => (
            <button key={role} type="button" onClick={() => onChange({ recipient_role: role })} className={`px-2 py-0.5 rounded-full font-mono text-[10px] border transition-colors ${form.recipient_role === role ? "bg-primary text-on-primary border-primary" : "bg-surface border-outline-variant text-on-surface-variant hover:text-on-surface"}`}>
              {role}
            </button>
          ))}
        </div>
        <label className="space-y-1 block sm:col-span-2">
          <span className="text-xs font-medium text-on-surface">Recipient Email Address</span>
          <input type="email" value={form.recipient_email} onChange={(e) => onChange({ recipient_email: e.target.value })} placeholder="ahmad.ali@company.com" className="w-full h-9 px-3 rounded-lg border border-outline-variant bg-surface font-mono text-xs text-on-surface" />
        </label>
      </div>
    </div>
  );
}

function CheckpointsSection({ form, onChange }: { readonly form: RepoNotificationSettings; readonly onChange: (p: Partial<RepoNotificationSettings>) => void }) {
  return (
    <div className="space-y-2.5">
      <h3 className="font-mono text-[11px] uppercase tracking-wider text-on-surface-variant font-bold">
        Email Trigger Checkpoints (sends when any selected condition becomes true)
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <CheckpointRow checked={form.notify_secrets_exposed} tone="danger" label="Secrets / Credentials Exposed" description="Trigger when 1 or more API keys, tokens, or .env secrets are exposed." onChange={(v) => onChange({ notify_secrets_exposed: v })} />
        <CheckpointRow checked={form.notify_no_secrets} tone="success" label="No Secrets Exposed (Clean)" description="Trigger confirmation when security scan finds 0 exposed secrets." onChange={(v) => onChange({ notify_no_secrets: v })} />
        <CheckpointRow checked={form.notify_score_above} tone="success" label="Quality Score ≥ Threshold" description="Notify when repository score meets or exceeds target." threshold={{ value: form.score_above_threshold, onChange: (v) => onChange({ score_above_threshold: v }) }} onChange={(v) => onChange({ notify_score_above: v })} />
        <CheckpointRow checked={form.notify_score_below} tone="danger" label="Quality Score < Threshold" description="Alert when repository score drops below minimum bar." threshold={{ value: form.score_below_threshold, onChange: (v) => onChange({ score_below_threshold: v }) }} onChange={(v) => onChange({ notify_score_below: v })} />
        <CheckpointRow checked={form.notify_layer_violations} tone="danger" label="Architectural Layer Violations" description="Alert when any Clean Architecture layer violation is found." onChange={(v) => onChange({ notify_layer_violations: v })} />
        <CheckpointRow checked={form.notify_circular_deps} tone="danger" label="Circular Dependencies" description="Alert when runtime dependency cycles are detected." onChange={(v) => onChange({ notify_circular_deps: v })} />
        <CheckpointRow checked={form.notify_critical_findings} tone="danger" label="Critical / High Findings" description="Alert when critical or high-severity smells are flagged." onChange={(v) => onChange({ notify_critical_findings: v })} />
        <CheckpointRow checked={form.notify_on_every_analysis} tone="neutral" label="Every Analyzed Commit" description="Always email the full PDF report after every commit analysis." onChange={(v) => onChange({ notify_on_every_analysis: v })} />
      </div>
    </div>
  );
}

function RecentLogsSection({ logs }: { readonly logs: readonly RepoNotificationLogItem[] }) {
  if (logs.length === 0) return null;
  return (
    <div className="space-y-2">
      <h3 className="font-mono text-[11px] uppercase tracking-wider text-on-surface-variant font-bold">Recent Email Deliveries ({logs.length})</h3>
      <ul className="divide-y divide-outline-variant rounded-lg border border-outline-variant bg-surface max-h-40 overflow-y-auto">
        {logs.map((l) => (
          <li key={l.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="min-w-0">
              <span className="font-semibold text-on-surface">{l.recipient_role} {l.recipient_name}</span>
              <span className="font-mono text-on-surface-variant"> ({l.recipient_email})</span>
              <div className="text-on-surface-variant truncate">{l.triggered_rules.join(" · ")}{l.error_message ? ` — ${l.error_message}` : ""}</div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Badge tone={l.status === "sent" ? "success" : "error"}>{l.status}{l.is_test ? " · test" : ""}</Badge>
              <span className="font-mono text-on-surface-variant">{l.sent_at.slice(0, 16).replace("T", " ")}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function useRepoNotificationModalState(repositoryId: string, onSaved?: (enabled: boolean) => void) {
  const [form, setForm] = useState<RepoNotificationSettings>(() => defaultRepoNotificationSettings(repositoryId));
  const [logs, setLogs] = useState<readonly RepoNotificationLogItem[]>([]);
  const [smtpConfigured, setSmtpConfigured] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [banner, setBanner] = useState<{ readonly tone: "success" | "error" | "warning"; readonly text: string } | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/repositories/${repositoryId}/notifications`, { cache: "no-store" })
      .then((r) => r.json())
      .then((body: ApiGetResponse) => {
        if (!active) return;
        if (body.settings) setForm(body.settings);
        setLogs(body.logs ?? []);
        setSmtpConfigured(Boolean(body.smtpConfigured));
      })
      .catch(() => { if (active) setBanner({ tone: "error", text: "Could not load repository notification settings." }); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [repositoryId]);

  const patchForm = (patch: Partial<RepoNotificationSettings>) => setForm((prev) => ({ ...prev, ...patch }));

  async function handleSave() {
    setSaving(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/repositories/${repositoryId}/notifications`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const body = (await res.json()) as { readonly settings?: RepoNotificationSettings; readonly message?: string };
      if (!res.ok) { setBanner({ tone: "error", text: body.message ?? "Could not save alert settings." }); return; }
      if (body.settings) setForm(body.settings);
      onSaved?.(Boolean(body.settings?.enabled ?? form.enabled));
      setBanner({ tone: "success", text: "Repository alert settings saved. Future commit analyses will evaluate these checkpoints automatically." });
    } finally { setSaving(false); }
  }

  async function handleSendTest() {
    setTesting(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/repositories/${repositoryId}/notifications/test`, { method: "POST" });
      const body = (await res.json()) as { readonly message?: string };
      setBanner({ tone: res.ok ? "success" : "error", text: body.message ?? (res.ok ? "Test email sent!" : "Test failed.") });
      const ref = await fetch(`/api/repositories/${repositoryId}/notifications`, { cache: "no-store" });
      if (ref.ok) setLogs(((await ref.json()) as ApiGetResponse).logs ?? []);
    } finally { setTesting(false); }
  }

  return { form, logs, smtpConfigured, loading, saving, testing, banner, patchForm, handleSave, handleSendTest };
}

function ModalBodyContent(props: {
  readonly repositoryFullName: string;
  readonly state: ReturnType<typeof useRepoNotificationModalState>;
}) {
  const { state: s, repositoryFullName } = props;
  if (s.loading) return <p className="font-mono text-xs text-on-surface-variant py-8 text-center">Loading repository alert configuration…</p>;
  const greetingPreview = `Dear ${s.form.recipient_role || "Team Lead"} ${s.form.recipient_name || "Ahmad Ali"}, ${repositoryFullName} has a new commit analysis update…`;
  return (
    <>
      {s.smtpConfigured === false ? (
        <Alert tone="warning">Platform Gmail SMTP is not enabled yet. Save your alert rules now — once your System Administrator saves Gmail credentials in Admin → Email / SMTP, emails will dispatch automatically.</Alert>
      ) : null}
      {s.banner ? <Alert tone={s.banner.tone}>{s.banner.text}</Alert> : null}
      <div className="p-3.5 rounded-lg border border-outline-variant bg-surface flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BellRing className={`w-4 h-4 ${s.form.enabled ? "text-success" : "text-on-surface-variant"}`} aria-hidden="true" />
          <div>
            <div className="text-xs font-semibold text-on-surface">Automated Commit Email Alerts</div>
            <div className="text-[11px] text-on-surface-variant">Sends a personalized email + formatted PDF stats report when triggered.</div>
          </div>
        </div>
        <label className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-on-surface cursor-pointer">
          <input type="checkbox" checked={s.form.enabled} onChange={(e) => s.patchForm({ enabled: e.target.checked })} className="w-4 h-4 accent-primary" />
          {s.form.enabled ? "Enabled" : "Paused"}
        </label>
      </div>
      <RecipientSection form={s.form} onChange={s.patchForm} />
      <CheckpointsSection form={s.form} onChange={s.patchForm} />
      <div className="p-3.5 rounded-lg border border-outline-variant bg-surface-container/60 space-y-1.5">
        <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-on-surface-variant font-bold">
          <Mail className="w-3.5 h-3.5 text-primary" aria-hidden="true" />Email Preview · <FileText className="w-3.5 h-3.5 text-primary" aria-hidden="true" />PDF Report Attached
        </div>
        <p className="text-xs text-on-surface italic">“{greetingPreview}”</p>
      </div>
      <RecentLogsSection logs={s.logs} />
    </>
  );
}

export function RepoNotificationSettingsModal({ repositoryId, repositoryFullName, onClose, onSaved }: RepoNotificationSettingsModalProps) {
  const s = useRepoNotificationModalState(repositoryId, onSaved);
  return (
    <div role="dialog" aria-modal="true" aria-label={`Alert settings for ${repositoryFullName}`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-outline-variant bg-surface-container-lowest shadow-elevated overflow-hidden">
        <div className="px-5 py-4 bg-header text-on-header flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Settings className="w-4 h-4 text-secondary shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="font-mono text-sm font-bold truncate">{repositoryFullName}</h2>
              <p className="font-mono text-[11px] text-on-header/75">Automated Email Alerts &amp; PDF Report Delivery</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close repository settings" className="p-1.5 rounded-lg hover:bg-header-subtle text-on-header/80 hover:text-on-header">
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="p-5 space-y-5 overflow-y-auto flex-1">
          <ModalBodyContent repositoryFullName={repositoryFullName} state={s} />
        </div>
        <div className="px-5 py-3.5 border-t border-outline-variant bg-surface flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <Button size="sm" variant="outline" loading={s.testing} disabled={s.loading || s.saving || !s.form.recipient_email || !s.smtpConfigured} onClick={() => void s.handleSendTest()}>
            <Send className="w-3.5 h-3.5" aria-hidden="true" />Send Test Report Now
          </Button>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={onClose}>Close</Button>
            <Button size="sm" variant="primary" loading={s.saving} disabled={s.loading} onClick={() => void s.handleSave()}>
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />Save Alert Settings
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
