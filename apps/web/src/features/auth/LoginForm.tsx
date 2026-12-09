"use client";

import { useActionState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { FormField, TextInput } from "@/components/ui/FormField";
import { Alert } from "@/components/ui/Primitives";
import { signInAction, type AuthActionResult } from "./actions";

export interface LoginFormProps {
  readonly nextPath: string;
  readonly bannerError?: string;
  readonly signedOut?: boolean;
  readonly sessionExpired?: boolean;
}

function LoginBanners(props: {
  readonly bannerError?: string;
  readonly signedOut: boolean;
  readonly sessionExpired: boolean;
  readonly actionError?: string;
}) {
  return (
    <>
      {props.signedOut ? <Alert tone="info">You have been signed out.</Alert> : null}
      {props.sessionExpired ? <Alert tone="warning">Your session expired. Please sign in again.</Alert> : null}
      {props.bannerError ? <Alert tone="error">{props.bannerError}</Alert> : null}
      {props.actionError ? <Alert tone="error">{props.actionError}</Alert> : null}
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
