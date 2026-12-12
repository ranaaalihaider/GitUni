"use client";

import { useEffect, useRef, useState } from "react";
import type { AnalysisJobRecord } from "@gituni/contracts";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

function getActiveIds(list: readonly AnalysisJobRecord[]): Set<string> {
  return new Set(list.filter((j) => j.status === "pending" || j.status === "processing").map((j) => j.id));
}

function upsertJob(prev: readonly AnalysisJobRecord[], updated: AnalysisJobRecord): readonly AnalysisJobRecord[] {
  const exists = prev.some((j) => j.id === updated.id);
  return exists ? prev.map((j) => (j.id === updated.id ? updated : j)) : [updated, ...prev];
}

function useJobsRealtimeChannel(
  repositoryId: string,
  activeIdsRef: React.MutableRefObject<Set<string>>,
  onCompletedRef: React.MutableRefObject<(() => void) | undefined>,
  setJobs: React.Dispatch<React.SetStateAction<readonly AnalysisJobRecord[]>>,
) {
  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    const channel = supabase
      .channel(`repo-jobs-${repositoryId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "analysis_jobs", filter: `repository_id=eq.${repositoryId}` },
        (payload) => {
          if (payload.eventType === "DELETE") {
            const oldId = (payload.old as { id?: string } | undefined)?.id;
            if (oldId) setJobs((prev) => prev.filter((j) => j.id !== oldId));
            onCompletedRef.current?.();
            return;
          }
          const updated = payload.new as AnalysisJobRecord | undefined;
          if (!updated?.id) return;
          const wasActive = activeIdsRef.current.has(updated.id);
          if (updated.status === "pending" || updated.status === "processing") {
            activeIdsRef.current.add(updated.id);
          } else if (wasActive) {
            activeIdsRef.current.delete(updated.id);
            onCompletedRef.current?.();
          }
          setJobs((prev) => upsertJob(prev, updated));
        },
      )
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [repositoryId, activeIdsRef, onCompletedRef, setJobs]);
}

function useJobsFallbackPoll(opts: {
  readonly repositoryId: string;
  readonly hasActive: boolean;
  readonly activeIdsRef: React.MutableRefObject<Set<string>>;
  readonly onCompletedRef: React.MutableRefObject<(() => void) | undefined>;
  readonly setJobs: React.Dispatch<React.SetStateAction<readonly AnalysisJobRecord[]>>;
}) {
  const { repositoryId, hasActive, activeIdsRef, onCompletedRef, setJobs } = opts;
  useEffect(() => {
    if (!hasActive) return;
    const poll = async () => {
      const res = await fetch(`/api/repositories/${repositoryId}/analyses`, { cache: "no-store" }).catch(() => null);
      if (!res?.ok) return;
      const body = (await res.json().catch(() => ({}))) as { jobs?: AnalysisJobRecord[] };
      if (!body.jobs) return;
      let finishedAny = false;
      for (const j of body.jobs) {
        if ((j.status === "completed" || j.status === "failed") && activeIdsRef.current.has(j.id)) {
          activeIdsRef.current.delete(j.id);
          finishedAny = true;
        }
      }
      setJobs(body.jobs);
      if (finishedAny) onCompletedRef.current?.();
    };
    const timer = window.setInterval(() => void poll(), 1500);
    return () => window.clearInterval(timer);
  }, [hasActive, repositoryId, activeIdsRef, onCompletedRef, setJobs]);
}

export function useRealtimeRepositoryJobs(
  repositoryId: string,
  initialJobs: readonly AnalysisJobRecord[],
  onJobCompleted?: () => void,
) {
  const [jobs, setJobs] = useState<readonly AnalysisJobRecord[]>(initialJobs);
  const onCompletedRef = useRef(onJobCompleted);
  onCompletedRef.current = onJobCompleted;
  const activeIdsRef = useRef<Set<string>>(getActiveIds(initialJobs));

  useEffect(() => {
    setJobs(initialJobs);
    activeIdsRef.current = getActiveIds(initialJobs);
  }, [initialJobs]);

  useJobsRealtimeChannel(repositoryId, activeIdsRef, onCompletedRef, setJobs);
  const hasActive = jobs.some((j) => j.status === "pending" || j.status === "processing");
  useJobsFallbackPoll({ repositoryId, hasActive, activeIdsRef, onCompletedRef, setJobs });

  return { jobs, setJobs };
}
