import { createServerSupabaseClient, getVerifiedUser } from "@/lib/supabase/server";

export async function getCurrentAuthUserId(): Promise<string | null> {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user?.id ?? null;
}

export type SessionCheckResult =
  | { readonly ok: true; readonly userId: string; readonly emailVerified: boolean }
  | { readonly ok: false; readonly status: number; readonly code: string; readonly message: string };

export async function checkSession(): Promise<SessionCheckResult> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", message: "Authentication required." };
  }
  const { data: status } = await supabase.rpc("get_my_account_status");
  if (status === "disabled") {
    return { ok: false, status: 403, code: "ACCOUNT_DISABLED", message: "Account is disabled." };
  }
  return { ok: true, userId: user.id, emailVerified: Boolean(user.email_confirmed_at) };
}
