"use client";

import { usePathname, useRouter } from "next/navigation";
import { GitCommit } from "lucide-react";
import { formatCommitOptionLabel } from "@/lib/repositories/commit-format";

export interface SnapshotOption {
  readonly id: string;
  readonly commitSha: string;
  readonly commitMessage?: string | null;
  readonly branch: string;
  readonly createdAt: string;
}

export interface SnapshotSelectorProps {
  readonly repositoryName: string;
  readonly snapshots: readonly SnapshotOption[];
  readonly selectedId: string;
  readonly baseHref: string;
}

const KNOWN_TABS = new Set(["metrics", "findings", "secrets", "graph", "diagrams", "wiki"]);

export function SnapshotSelector({
  repositoryName,
  snapshots,
  selectedId,
  baseHref,
}: SnapshotSelectorProps) {
  const router = useRouter();
  const pathname = usePathname();
  if (snapshots.length === 0) return null;

  const lastSegment = pathname.split("/").filter(Boolean).at(-1) ?? "";
  const tabSuffix = KNOWN_TABS.has(lastSegment) ? `/${lastSegment}` : "/metrics";
  const current = snapshots.find((s) => s.id === selectedId);
  const selectTitle = current?.commitMessage
    ? `${current.branch} @ ${current.commitSha.slice(0, 7)} — ${current.commitMessage}`
    : undefined;

  return (
    <div className="pt-0.5">
      <label className="sr-only" htmlFor="snapshot-switcher">Select analysis snapshot for {repositoryName}</label>
      <div className="flex items-center gap-1.5">
        <GitCommit className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
        <select
          id="snapshot-switcher"
          aria-label="Select analysis snapshot"
          title={selectTitle}
          value={selectedId}
          onChange={(e) => router.push(`${baseHref}/${e.target.value}${tabSuffix}`)}
          className="w-full h-8 px-2 rounded bg-surface border border-outline-variant font-mono text-mono-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
        >
          {snapshots.map((s) => (
            <option key={s.id} value={s.id} title={s.commitMessage ?? undefined}>
              {formatCommitOptionLabel({ branch: s.branch, sha: s.commitSha, message: s.commitMessage, dateIso: s.createdAt, maxLen: 38 })}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
