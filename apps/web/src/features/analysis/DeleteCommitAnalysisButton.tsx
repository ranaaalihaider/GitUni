"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";

export interface DeleteCommitAnalysisButtonProps {
  readonly analysisId: string;
  readonly commitSha: string;
  readonly redirectTo?: string;
  readonly variant?: "icon" | "full";
}

export function DeleteCommitAnalysisButton({ analysisId, commitSha, redirectTo, variant = "icon" }: DeleteCommitAnalysisButtonProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function handleDelete() {
    const shortSha = commitSha.slice(0, 7);
    const ok = window.confirm(`Permanently delete all saved analysis results (metrics, findings, dependency graph, diagrams, and quality score) for commit ${shortSha} from the database?`);
    if (!ok) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/analyses/${analysisId}`, { method: "DELETE" });
      if (res.ok) {
        if (redirectTo) router.push(redirectTo);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  if (variant === "full") {
    return (
      <button type="button" disabled={busy} onClick={() => { void handleDelete(); }} className="w-full h-8 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-error/35 bg-error-container/75 text-on-error-container font-label text-label-sm font-semibold hover:bg-error hover:text-on-error disabled:opacity-50 transition-colors">
        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
        {busy ? "Deleting commit data…" : "Delete commit results"}
      </button>
    );
  }

  return (
    <button type="button" disabled={busy} onClick={() => { void handleDelete(); }} title={`Delete saved results for commit ${commitSha.slice(0, 7)}`} aria-label={`Delete saved analysis results for commit ${commitSha.slice(0, 7)}`} className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-error/30 bg-error-container/60 text-on-error-container hover:bg-error hover:text-on-error disabled:opacity-50 transition-colors">
      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
    </button>
  );
}
