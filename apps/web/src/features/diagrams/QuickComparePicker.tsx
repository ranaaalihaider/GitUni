"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { GitCompareArrows } from "lucide-react";
import { Alert, Card } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";
import { formatCommitOptionLabel } from "@/lib/repositories/commit-format";

export interface ComparableRepoItem {
  readonly id: string;
  readonly fullName: string;
  readonly defaultBranch: string;
  readonly commits: ReadonlyArray<{ readonly commitSha: string; readonly commitMessage?: string | null; readonly branch: string; readonly completedAt: string }>;
}

function PickerSelectRow(props: {
  readonly eligible: readonly ComparableRepoItem[];
  readonly activeRepo: ComparableRepoItem | null;
  readonly baseSha: string;
  readonly headSha: string;
  readonly busy: boolean;
  readonly onRepoChange: (id: string) => void;
  readonly onBaseSha: (sha: string) => void;
  readonly onHeadSha: (sha: string) => void;
  readonly onSubmit: () => void;
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
      <label className="space-y-1 text-label-sm text-on-surface-variant">
        <span>Repository</span>
        <select value={props.activeRepo?.id ?? ""} onChange={(e) => props.onRepoChange(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-body-sm text-on-surface">
          {props.eligible.map((r) => <option key={r.id} value={r.id}>{r.fullName}</option>)}
        </select>
      </label>
      <label className="space-y-1 text-label-sm text-on-surface-variant">
        <span>Commit 1 (Base)</span>
        <select value={props.baseSha} onChange={(e) => props.onBaseSha(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest font-mono text-mono-sm text-on-surface">
          {props.activeRepo?.commits.map((c) => <option key={c.commitSha} value={c.commitSha} title={c.commitMessage ?? undefined}>{formatCommitOptionLabel({ branch: c.branch, sha: c.commitSha, message: c.commitMessage, dateIso: c.completedAt, maxLen: 36 })}</option>)}
        </select>
      </label>
      <label className="space-y-1 text-label-sm text-on-surface-variant">
        <span>Commit 2 (Head)</span>
        <select value={props.headSha} onChange={(e) => props.onHeadSha(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest font-mono text-mono-sm text-on-surface">
          {props.activeRepo?.commits.map((c) => <option key={c.commitSha} value={c.commitSha} title={c.commitMessage ?? undefined}>{formatCommitOptionLabel({ branch: c.branch, sha: c.commitSha, message: c.commitMessage, dateIso: c.completedAt, maxLen: 36 })}</option>)}
        </select>
      </label>
      <Button variant="primary" disabled={props.busy} onClick={props.onSubmit} className="h-9">
        <GitCompareArrows className="w-4 h-4" aria-hidden="true" />{props.busy ? "Opening…" : "Compare Commits"}
      </Button>
    </div>
  );
}

export function QuickComparePicker({ repos }: { readonly repos: readonly ComparableRepoItem[] }) {
  const router = useRouter();
  const eligible = repos.filter((r) => r.commits.length >= 2);
  const [repoId, setRepoId] = useState(eligible[0]?.id ?? "");
  const activeRepo = eligible.find((r) => r.id === repoId) ?? eligible[0] ?? null;
  const [baseSha, setBaseSha] = useState(activeRepo?.commits[1]?.commitSha ?? "");
  const [headSha, setHeadSha] = useState(activeRepo?.commits[0]?.commitSha ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (eligible.length === 0) return null;

  function onRepoChange(nextId: string) {
    setRepoId(nextId);
    const next = eligible.find((r) => r.id === nextId);
    setHeadSha(next?.commits[0]?.commitSha ?? "");
    setBaseSha(next?.commits[1]?.commitSha ?? "");
    setError(null);
  }

  async function handleCompare() {
    if (!activeRepo || !baseSha || !headSha || baseSha === headSha) { setError("Choose two different analyzed commits."); return; }
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/comparisons", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repositoryId: activeRepo.id, branch: activeRepo.defaultBranch || "main", baseCommitSha: baseSha, headCommitSha: headSha }),
      });
      const body = (await res.json().catch(() => ({}))) as { comparison?: { id: string }; message?: string };
      if (!res.ok || !body.comparison?.id) setError(body.message ?? "Could not create comparison.");
      else router.push(`/compare/${body.comparison.id}`);
    } catch { setError("Network error while creating comparison."); }
    finally { setBusy(false); }
  }

  return (
    <Card className="p-5 space-y-4">
      <div className="space-y-0.5">
        <h2 className="font-title text-title-md text-on-surface">Compare Two Analyzed Commits</h2>
        <p className="text-body-sm text-on-surface-variant">Open any two commits of the same repository in Side-by-Side or Green/Red Overlay Diff mode.</p>
      </div>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <PickerSelectRow eligible={eligible} activeRepo={activeRepo} baseSha={baseSha} headSha={headSha} busy={busy} onRepoChange={onRepoChange} onBaseSha={setBaseSha} onHeadSha={setHeadSha} onSubmit={() => { void handleCompare(); }} />
    </Card>
  );
}
