import type { AccountStatus } from "@gituni/contracts";
import { syncSupabaseAuthBanStatus } from "@/lib/supabase/auth-ban";

export function syncAdminUserAuthBan(userId: string, status: AccountStatus) {
  return syncSupabaseAuthBanStatus(userId, status);
}
