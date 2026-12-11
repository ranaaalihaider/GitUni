import "server-only";
import type { AccountStatus } from "@gituni/contracts";
import { createServiceSupabaseClient } from "./admin";
import { logSafeError } from "@/lib/errors/redaction";

/**
 * SECR-54: Sole admin-path module permitted to use the Supabase service-role key,
 * strictly for synchronizing Supabase Auth ban_duration after an audited status RPC commits.
 */
export async function syncSupabaseAuthBanStatus(
  targetUserId: string,
  targetStatus: AccountStatus,
): Promise<"ok" | "failed"> {
  try {
    const admin = createServiceSupabaseClient();
    const banDuration = targetStatus === "disabled" ? "876000h" : "none";
    const { error } = await admin.auth.admin.updateUserById(targetUserId, {
      ban_duration: banDuration,
    });
    if (error) {
      logSafeError("syncSupabaseAuthBanStatus", "AUTH_BAN_SYNC_FAILED", error.message);
      return "failed";
    }
    return "ok";
  } catch (err) {
    logSafeError("syncSupabaseAuthBanStatus", "AUTH_BAN_SYNC_EXCEPTION", String(err));
    return "failed";
  }
}
