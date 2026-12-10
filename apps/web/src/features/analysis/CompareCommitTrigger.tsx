"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GitCompareArrows } from "lucide-react";
import { Button } from "@/components/ui/Button";

export interface CompareCommitTriggerProps {
  readonly repositoryId: string;
  readonly currentCommitSha: string;
  readonly currentBranch: string;
  readonly siblingSnapshots: ReadonlyArray<{
    readonly id: string;
    readonly commitSha: string;
    readonly commitMessage?: string | null;
    readonly branch: string;
    readonly createdAt: string;
  }>;
}

function SiblingCommitPopover(props: {
  readonly repositoryId: string;
  readonly currentCommitSha: string;
  readonly commits: CompareCommitTriggerProps["siblingSnapshots"];
  readonly busySha: string | null;
  readonly err: string | null;
  readonly onClose: () => void;
  readonly onPick: (baseSha: string, branch: string) => void;
}) {
  return (
    <div className="absolute right-0 mt-2 w-80 rounded-xl border border-outline-variant bg-surface-container-lowest shadow-elevated p-3 z-40 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-label-md font-semibold text-on-surface">Compare with {props.currentCommitSha.slice(0, 7)}</span>
        <button type="button" onClick={props.onClose} className="text-label-sm text-on-surface-variant hover:text-on-surface">Close</button>
      </div>
      {props.err ? <p className="text-label-sm text-error">{props.err}</p> : null}
      {props.commits.length === 0 ? (
        <div className="space-y-2 text-body-sm text-on-surface-variant">
          <p>Analyze a second commit of this repository to compare Side-by-Side or Overlay Diff.</p>
          <Link href={`/repositories/${props.repositoryId}`} onClick={props.onClose} className="inline-flex items-center text-label-md text-secondary font-medium hover:underline">
            Analyze another commit →
          </Link>
        </div>
      ) : (
        <ul className="divide-y divide-outline-variant max-h-56 overflow-y-auto">
          {props.commits.map((s) => (
            <li key={s.id} className="py-1.5">
              <button type="button" disabled={props.busySha !== null} onClick={() => props.onPick(s.commitSha, s.branch)} title={s.commitMessage ?? undefined} className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-surface flex items-center justify-between gap-2 text-body-sm transition-colors">
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-mono-sm text-on-surface">{s.branch} @ {s.commitSha.slice(0, 7)}</span>
                  {s.commitMessage ? <span className="block text-xs text-on-surface-variant truncate">{s.commitMessage}</span> : null}
                </span>
                <span className="text-label-sm text-secondary font-medium shrink-0">{props.busySha === s.commitSha ? "Opening…" : "Compare →"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CompareCommitTrigger({ repositoryId, currentCommitSha, currentBranch, siblingSnapshots }: CompareCommitTriggerProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busySha, setBusySha] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const uniqueOtherCommits = siblingSnapshots.filter(
    (s, idx, arr) => s.commitSha !== currentCommitSha && arr.findIndex((x) => x.commitSha === s.commitSha) === idx,
  );

  async function startCompare(baseSha: string, branch: string) {
    setBusySha(baseSha); setErr(null);
    try {
      const res = await fetch("/api/comparisons", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repositoryId, branch: branch || currentBranch, baseCommitSha: baseSha, headCommitSha: currentCommitSha }),
      });
      const body = (await res.json().catch(() => ({}))) as { comparison?: { id: string }; message?: string };
      if (!res.ok || !body.comparison?.id) setErr(body.message ?? "Could not start comparison.");
      else { setOpen(false); router.push(`/compare/${body.comparison.id}`); }
    } catch { setErr("Network error starting comparison."); }
    finally { setBusySha(null); }
  }

  return (
    <div className="relative">
      <Button size="sm" variant="outline" onClick={() => setOpen((v) => !v)} title="Compare this commit with another analyzed commit (Side-by-Side & Overlay Diff)">
        <GitCompareArrows className="w-3.5 h-3.5" aria-hidden="true" /><span className="hidden sm:inline">Compare</span>
      </Button>
      {open ? <SiblingCommitPopover repositoryId={repositoryId} currentCommitSha={currentCommitSha} commits={uniqueOtherCommits} busySha={busySha} err={err} onClose={() => setOpen(false)} onPick={(sha, br) => { void startCompare(sha, br); }} /> : null}
    </div>
  );
}
