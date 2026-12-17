"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { SafeErrorResponse } from "@gituni/contracts";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  forgotPasswordSchema,
  registerSchema,
  resetPasswordSchema,
  sanitizeSafeRedirectPath,
  signInSchema,
} from "@/lib/validation/auth";
import { mapAuthError, zodToSafeError } from "@/lib/errors/safe-errors";
import {
  isHourlyIpRateLimited,
  isSignInRateLimited,
  recordAuthEvent,
} from "@/lib/security/rate-limit";
import { getDisableReasonByEmail, type AccountDisableDetails } from "@/lib/auth/disable-reason";

export interface AuthActionResult {
  readonly ok: boolean;
  readonly message?: string;
  readonly error?: SafeErrorResponse;
  readonly disabledDetails?: AccountDisableDetails | null;
  readonly redirectTo?: string;
}

async function getOriginUrl(): Promise<string> {
  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") ?? hdrs.get("host") ?? "localhost:3000";
  const proto = hdrs.get("x-forwarded-proto") ?? (host.includes("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function registerAction(
  _prev: AuthActionResult | null,
  formData: FormData
): Promise<AuthActionResult> {
  const parsed = registerSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    username: formData.get("username"),
    displayName: formData.get("displayName"),
    category: formData.get("category"),
  });
  if (!parsed.success) return { ok: false, error: zodToSafeError(parsed.error) };
  if (await isHourlyIpRateLimited("signup")) {
    return { ok: false, error: { code: "RATE_LIMITED", message: "Too many sign-up attempts. Please try again later." } };
  }
  return completeRegistration(parsed.data);
}

async function completeRegistration(input: {
  readonly email: string;
  readonly password: string;
  readonly username: string;
  readonly displayName: string;
  readonly category: string;
}): Promise<AuthActionResult> {
  const origin = await getOriginUrl();
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      emailRedirectTo: `${origin}/auth/callback?next=/onboarding/connect-github`,
      data: { category: input.category, display_name: input.displayName, username: input.username },
    },
  });
  if (error) return { ok: false, error: mapAuthError("registerAction", error.message) };
  await recordAuthEvent({ event: "signup", userId: data.user?.id ?? null, email: input.email, meta: { category: input.category } });
  if (data.session && data.user) {
    await supabase.from("profiles").update({ username: input.username, display_name: input.displayName, onboarding_completed: true }).eq("id", data.user.id);
    return { ok: true, redirectTo: "/onboarding/connect-github" };
  }
  return { ok: true, message: "Account created. Check your inbox and click the verification link before signing in." };
}

async function resolvePostSignIn(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  userId: string,
  email: string,
  rawNext: string,
): Promise<AuthActionResult> {
  // Run the status check, admin check and audit-event insert concurrently.
  const [{ data: accountStatus }, { data: isAdminFlag }] = await Promise.all([
    supabase.rpc("get_my_account_status"),
    supabase.rpc("is_admin"),
    recordAuthEvent({ event: "signin_ok", userId, email }),
  ]);
  if (accountStatus === "disabled") return { ok: true, redirectTo: "/account-disabled" };
  const nextPath = sanitizeSafeRedirectPath(rawNext);
  if (isAdminFlag === true) {
    const adminDest = nextPath.startsWith("/admin") || nextPath.startsWith("/settings") ? nextPath : "/admin";
    return { ok: true, redirectTo: adminDest };
  }
  return { ok: true, redirectTo: nextPath };
}

export async function signInAction(
  _prev: AuthActionResult | null,
  formData: FormData
): Promise<AuthActionResult> {
  const parsed = signInSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { ok: false, error: zodToSafeError(parsed.error) };
  const { email, password } = parsed.data;
  if (await isSignInRateLimited(email)) {
    return { ok: false, error: { code: "RATE_LIMITED", message: "Too many failed sign-in attempts. Please wait 15 minutes and try again." } };
  }
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    await recordAuthEvent({ event: "signin_fail", email });
    if ((error?.message ?? "").toLowerCase().includes("banned")) {
      const disabledDetails = await getDisableReasonByEmail(email).catch(() => null);
      return { ok: false, error: { code: "ACCOUNT_DISABLED", message: "Your account has been disabled by a System Administrator." }, disabledDetails };
    }
    return { ok: false, error: mapAuthError("signInAction", error?.message) };
  }
  return resolvePostSignIn(supabase, data.user.id, email, String(formData.get("next") ?? ""));
}

export async function signInWithGitHubAction(nextPath?: string): Promise<void> {
  const origin = await getOriginUrl();
  const safeNext = sanitizeSafeRedirectPath(nextPath);
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "github",
    options: {
      scopes: "read:user user:email",
      redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
    },
  });
  if (error || !data.url) {
    redirect(`/login?error=${encodeURIComponent("GitHub sign-in could not be started.")}`);
  }
  redirect(data.url);
}

export async function forgotPasswordAction(
  _prev: AuthActionResult | null,
  formData: FormData
): Promise<AuthActionResult> {
  const parsed = forgotPasswordSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return { ok: false, error: zodToSafeError(parsed.error) };
  }
  if (await isHourlyIpRateLimited("reset_requested")) {
    return {
      ok: true,
      message: "If an account exists for that email, a password reset link has been sent.",
    };
  }
  const origin = await getOriginUrl();
  const supabase = await createServerSupabaseClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}/auth/callback?next=/reset-password`,
  });
  await recordAuthEvent({ event: "reset_requested", email: parsed.data.email });
  return {
    ok: true,
    message: "If an account exists for that email, a password reset link has been sent.",
  };
}

export async function resetPasswordAction(
  _prev: AuthActionResult | null,
  formData: FormData
): Promise<AuthActionResult> {
  const parsed = resetPasswordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return { ok: false, error: zodToSafeError(parsed.error) };
  }
  const supabase = await createServerSupabaseClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    return {
      ok: false,
      error: {
        code: "SESSION_EXPIRED",
        message: "Your reset link has expired. Please request a new password reset.",
      },
    };
  }
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return { ok: false, error: mapAuthError("resetPasswordAction", error.message) };
  }
  await recordAuthEvent({ event: "reset_completed", userId: userData.user.id });
  const { data: isAdminFlag } = await supabase.rpc("is_admin");
  await supabase.auth.signOut({ scope: "others" });
  return {
    ok: true,
    message: "Password updated. Other sessions have been signed out.",
    redirectTo: isAdminFlag === true ? "/admin" : "/repositories",
  };
}

export async function signOutAction(scope: "local" | "global" = "local"): Promise<void> {
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) {
    await recordAuthEvent({ event: "signout", userId: data.user.id, meta: { scope } });
  }
  await supabase.auth.signOut({ scope });
  redirect("/login?signedOut=1");
}
