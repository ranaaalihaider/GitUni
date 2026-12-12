"use client";

import { useEffect, useState } from "react";
import { Code2, X } from "lucide-react";
import { Alert, Badge } from "@/components/ui/Primitives";
import { Button } from "@/components/ui/Button";

export interface EvidenceRequest {
  readonly path: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly title?: string;
}

interface SnippetPayload {
  readonly path: string;
  readonly commitSha: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly totalLines: number;
  readonly lines: ReadonlyArray<{ readonly line: number; readonly text: string }>;
}

function useLiveSnippet(snapshotId: string, request: EvidenceRequest | null) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [snippet, setSnippet] = useState<SnippetPayload | null>(null);

  useEffect(() => {
    if (!request) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSnippet(null);
    const start = Math.max(1, request.startLine - 3);
    const end = Math.min(start + 79, Math.max(request.endLine + 3, start + 25));
    const url = `/api/analyses/${snapshotId}/evidence?path=${encodeURIComponent(request.path)}&start=${start}&end=${end}`;
    fetch(url, { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as SnippetPayload & { message?: string };
        if (cancelled) return;
        if (!res.ok) setError(body.message ?? "Could not fetch live source snippet.");
        else setSnippet(body);
      })
      .catch(() => { if (!cancelled) setError("Network error while fetching live source snippet."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [snapshotId, request]);

  return { loading, error, snippet };
}

export function EvidenceModal({
  snapshotId,
  request,
  onClose,
}: {
  readonly snapshotId: string;
  readonly request: EvidenceRequest | null;
  readonly onClose: () => void;
}) {
  const { loading, error, snippet } = useLiveSnippet(snapshotId, request);
  if (!request) return null;

  return (
    <div role="dialog" aria-modal="true" aria-label="Live source evidence" className="fixed inset-0 z-[70] bg-black/40 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl max-h-[85vh] rounded-md bg-surface-container-lowest border border-outline-variant shadow-xl flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-outline-variant flex items-center justify-between gap-3 bg-surface">
          <div className="min-w-0 flex items-center gap-2">
            <Code2 className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <span className="font-mono text-mono-sm text-on-surface truncate">{request.path}</span>
            <Badge tone="secondary">Live from GitHub · ≤80 lines</Badge>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close evidence viewer"><X className="w-4 h-4" /></Button>
        </div>
        <div className="p-4 overflow-auto flex-1 space-y-3">
          {request.title ? <p className="text-body-sm text-on-surface-variant">{request.title}</p> : null}
          {loading ? <p className="text-body-sm text-on-surface-variant">Fetching pinned commit source from GitHub (not stored in database)…</p> : null}
          {error ? <Alert tone="error">{error}</Alert> : null}
          {snippet ? (
            <pre className="rounded bg-surface border border-outline-variant p-3 text-mono-sm font-mono overflow-x-auto leading-relaxed">
              {snippet.lines.map((l) => (
                <div key={l.line} className={`flex gap-3 px-1.5 ${l.line >= request.startLine && l.line <= request.endLine ? "bg-warning/15" : ""}`}>
                  <span className="w-10 text-right select-none text-on-surface-variant shrink-0">{l.line}</span>
                  <span className="text-on-surface whitespace-pre">{l.text}</span>
                </div>
              ))}
            </pre>
          ) : null}
        </div>
      </div>
    </div>
  );
}
