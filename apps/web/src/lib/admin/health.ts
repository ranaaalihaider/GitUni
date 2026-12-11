import { ADMIN_CONFIG, type AdminJobHealth } from "@gituni/contracts";

export interface JobFlagInput {
  readonly status: "pending" | "processing" | "completed" | "failed";
  readonly heartbeatAgeSeconds: number | null;
  readonly runningMinutes: number | null;
  readonly pendingMinutes: number | null;
}

export function evaluateJobFlags(input: JobFlagInput): {
  readonly isStale: boolean;
  readonly isStuck: boolean;
} {
  const staleLimit = ADMIN_CONFIG.jobs.staleHeartbeatSeconds;
  const stuckProcLimit = ADMIN_CONFIG.jobs.stuckProcessingMinutes;
  const stuckPendingLimit = ADMIN_CONFIG.jobs.pendingBacklogMinutes;

  const isStale =
    input.status === "processing" &&
    input.heartbeatAgeSeconds !== null &&
    input.heartbeatAgeSeconds > staleLimit;

  const isStuck =
    (input.status === "processing" &&
      input.runningMinutes !== null &&
      input.runningMinutes > stuckProcLimit) ||
    (input.status === "pending" &&
      input.pendingMinutes !== null &&
      input.pendingMinutes > stuckPendingLimit);

  return { isStale, isStuck };
}

export interface QueueHealthInput {
  readonly pending: number;
  readonly staleCount: number;
  readonly oldestPendingAgeSeconds: number | null;
  readonly completedWindow: number;
  readonly failedWindow: number;
  readonly hasRecentWorkerActivity: boolean;
}

export function evaluateQueueHealth(input: QueueHealthInput): AdminJobHealth {
  const backlogSeconds = ADMIN_CONFIG.jobs.pendingBacklogMinutes * 60;
  const totalFinished = input.completedWindow + input.failedWindow;
  const failureRate = totalFinished > 0 ? input.failedWindow / totalFinished : 0;

  if (input.pending > 0 && !input.hasRecentWorkerActivity) {
    return "down";
  }
  if (
    input.staleCount > 0 ||
    (input.oldestPendingAgeSeconds ?? 0) > backlogSeconds ||
    (totalFinished >= 10 && failureRate > 0.3)
  ) {
    return "degraded";
  }
  return "healthy";
}
