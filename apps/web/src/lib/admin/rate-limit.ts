import { ADMIN_CONFIG } from "@gituni/contracts";

export type AdminRateBucket = "api" | "mutation" | "reveal_email";

const WINDOW_MS = 60_000;
const BUCKET_LIMITS: Readonly<Record<AdminRateBucket, number>> = {
  api: ADMIN_CONFIG.rateLimit.adminApiPerMinute,
  mutation: ADMIN_CONFIG.rateLimit.mutationPerMinute,
  reveal_email: ADMIN_CONFIG.rateLimit.revealEmailPerMinute,
};

const buckets = new Map<string, number[]>();

export function checkAdminRateLimit(adminUserId: string, bucket: AdminRateBucket, now = Date.now()): boolean {
  const key = `${adminUserId}:${bucket}`;
  const cutoff = now - WINDOW_MS;
  const recent = (buckets.get(key) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= BUCKET_LIMITS[bucket]) {
    buckets.set(key, recent);
    return false;
  }
  recent.push(now);
  buckets.set(key, recent);
  return true;
}

export function resetAdminRateLimitsForTest(): void {
  buckets.clear();
}
