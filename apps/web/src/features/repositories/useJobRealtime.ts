"use client";

import { useEffect, useState } from "react";
import type { AnalysisJobRecord } from "@gituni/contracts";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

export function useRealtimeRepositoryJobs(
  repositoryId: string,
  initialJobs: readonly AnalysisJobRecord[]
) {
  const [jobs, setJobs] = useState<readonly AnalysisJobRecord[]>(initialJobs);

  useEffect(() => {
    setJobs(initialJobs);
  }, [initialJobs]);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    const channel = supabase
      .channel(`repo-jobs-${repositoryId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "analysis_jobs",
          filter: `repository_id=eq.${repositoryId}`,
        },
        (payload) => {
          const updated = payload.new as AnalysisJobRecord | undefined;
          if (!updated?.id) return;
          setJobs((prev) => {
            const exists = prev.some((j) => j.id === updated.id);
            if (!exists) return [updated, ...prev];
            return prev.map((j) => (j.id === updated.id ? updated : j));
          });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [repositoryId]);

  useEffect(() => {
    const hasActive = jobs.some((j) => j.status === "pending" || j.status === "processing");
    if (!hasActive) return;

    const timer = setInterval(async () => {
      const res = await fetch(`/api/repositories/${repositoryId}/analyses`, { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json()) as { jobs?: AnalysisJobRecord[] };
      if (body.jobs) setJobs(body.jobs);
    }, 3000);
    return () => clearInterval(timer);
  }, [jobs, repositoryId]);

  return { jobs, setJobs };
}
