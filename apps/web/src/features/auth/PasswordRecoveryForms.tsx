"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { FormField, TextInput } from "@/components/ui/FormField";
import { Alert } from "@/components/ui/Primitives";
import {
  forgotPasswordAction,
  resetPasswordAction,
  type AuthActionResult,
} from "@/lib/auth/actions";

export interface ForgotPasswordFormProps {
  readonly defaultEmail?: string;
}

export function ForgotPasswordForm({ defaultEmail = "" }: ForgotPasswordFormProps) {
  const [state, action, pending] = useActionState<AuthActionResult | null, FormData>(
    forgotPasswordAction,
    null
  );

  return (
    <form action={action} className="space-y-4" noValidate>
      {state?.ok && state.message ? <Alert tone="success">{state.message}</Alert> : null}
      {state?.error ? <Alert tone="error">{state.error.message}</Alert> : null}
      <FormField id="forgot-email" label="Registered email address" required error={state?.error?.fieldErrors?.email}>
        <TextInput id="forgot-email" name="email" type="email" defaultValue={defaultEmail} placeholder="you@university.edu" required />
      </FormField>
      <Button type="submit" variant="primary" loading={pending} className="w-full">
        Send password reset link
      </Button>
    </form>
  );
}

export interface ResetPasswordFormProps {
  readonly hasActiveSession: boolean;
}

export function ResetPasswordForm({ hasActiveSession }: ResetPasswordFormProps) {
  const router = useRouter();
  const [state, action, pending] = useActionState<AuthActionResult | null, FormData>(
    resetPasswordAction,
    null
  );

  useEffect(() => {
    if (state?.ok && state.redirectTo) {
      router.push(state.redirectTo);
      router.refresh();
    }
  }, [router, state]);

  if (!hasActiveSession) {
    return (
      <Alert tone="error" title="Reset link invalid or expired">
        Request a fresh password recovery email to verify account ownership.
      </Alert>
    );
  }

  return (
    <form action={action} className="space-y-4" noValidate>
      {state?.error ? <Alert tone="error">{state.error.message}</Alert> : null}
      {state?.ok && state.message ? <Alert tone="success">{state.message}</Alert> : null}
      <FormField id="reset-password" label="New password" required hint="At least 10 characters with a letter and a number." error={state?.error?.fieldErrors?.password}>
        <TextInput id="reset-password" name="password" type="password" autoComplete="new-password" required />
      </FormField>
      <FormField id="reset-confirm" label="Confirm new password" required error={state?.error?.fieldErrors?.confirmPassword}>
        <TextInput id="reset-confirm" name="confirmPassword" type="password" autoComplete="new-password" required />
      </FormField>
      <Button type="submit" variant="primary" loading={pending} className="w-full">
        Update password
      </Button>
    </form>
  );
}
