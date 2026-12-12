"use client";

import { useActionState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { FormField, TextInput } from "@/components/ui/FormField";
import { Alert } from "@/components/ui/Primitives";
import type { AccountDisableDetails } from "@/lib/auth/disable-reason";
import { signInAction, type AuthActionResult } from "@/lib/auth/actions";

export interface LoginFormProps {
  readonly nextPath: string;
  readonly bannerError?: string;
  readonly signedOut?: boolean;
  readonly sessionExpired?: boolean;
}

function DisabledAccountBanner({ details }: { readonly details: AccountDisableDetails | null | undefined }) {
  return (
    <div role="alert" className="rounded-lg border border-error/45 bg-error-container/75 p-4 space-y-2 text-on-error-container">
      <div className="flex items-center gap-2 font-semibold text-sm">
        <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Account Disabled by Administrator</span>
      </div>
      {details ? (
        <div className="space-y-1.5 text-xs">
          <div>
            <span className="font-mono uppercase tracking-wider opacity-80">Category: </span>
            <span className="font-semibold">{details.reasonLabel}</span>
          </div>
          {details.reasonText ? (
            <div className="p-2.5 rounded bg-surface-container-lowest/90 border border-error/25 text-on-surface leading-relaxed">
              <span className="block font-mono text-[10px] uppercase tracking-wider text-on-surface-variant mb-0.5">Reason stated by administrator</span>
              {details.reasonText}
            </div>
          ) : null}
          {details.disabledAt ? (
            <div className="font-mono text-[11px] opacity-80">
              Disabled on: {details.disabledAt.slice(0, 19).replace("T", " ")} UTC
            </div>
          ) : null}
        </div>
      ) : (
        <p className="text-xs leading-relaxed">
          Your account is currently disabled and cannot sign in. Contact your System Administrator for assistance.
        </p>
      )}
    </div>
  );
}

function LoginBanners(props: {
  readonly bannerError?: string;
  readonly signedOut: boolean;
  readonly sessionExpired: boolean;
  readonly actionError?: string;
  readonly isDisabled?: boolean;
  readonly disabledDetails?: AccountDisableDetails | null;
}) {
  return (
    <>
      {props.signedOut ? <Alert tone="info">You have been signed out.</Alert> : null}
      {props.sessionExpired ? <Alert tone="warning">Your session expired. Please sign in again.</Alert> : null}
      {props.bannerError ? <Alert tone="error">{props.bannerError}</Alert> : null}
      {props.isDisabled ? (
        <DisabledAccountBanner details={props.disabledDetails} />
      ) : props.actionError ? (
        <Alert tone="error">{props.actionError}</Alert>
      ) : null}
    </>
  );
}

export function LoginForm({
  nextPath,
  bannerError,
  signedOut = false,
  sessionExpired = false,
}: LoginFormProps) {
  const router = useRouter();
  const [state, action, pending] = useActionState<AuthActionResult | null, FormData>(
    signInAction,
    null
  );

  useEffect(() => {
    if (state?.ok && state.redirectTo) {
      router.push(state.redirectTo);
      router.refresh();
    }
  }, [router, state]);

  const fieldErrors = state?.error?.fieldErrors;

  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="next" value={nextPath} />
      <LoginBanners
        bannerError={bannerError}
        signedOut={signedOut}
        sessionExpired={sessionExpired}
        actionError={state?.error?.message}
        isDisabled={state?.error?.code === "ACCOUNT_DISABLED"}
        disabledDetails={state?.disabledDetails}
      />
      <FormField id="login-email" label="Email address" required error={fieldErrors?.email}>
        <TextInput id="login-email" name="email" type="email" autoComplete="email" placeholder="you@university.edu" hasError={Boolean(fieldErrors?.email)} required />
      </FormField>
      <FormField id="login-password" label="Password" required error={fieldErrors?.password}>
        <TextInput id="login-password" name="password" type="password" autoComplete="current-password" placeholder="Enter your password" hasError={Boolean(fieldErrors?.password)} required />
      </FormField>
      <div className="flex items-center justify-end">
        <Link href="/forgot-password" className="font-label text-label-md text-secondary hover:underline">
          Forgot password?
        </Link>
      </div>
      <Button type="submit" variant="primary" loading={pending} className="w-full">
        Sign in
      </Button>
    </form>
  );
}
