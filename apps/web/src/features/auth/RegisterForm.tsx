"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { ProfileCategory } from "@gituni/contracts";
import { Button } from "@/components/ui/Button";
import { FormField, TextInput } from "@/components/ui/FormField";
import { Alert } from "@/components/ui/Primitives";
import { registerAction, type AuthActionResult } from "@/lib/auth/actions";
import { CategorySelector } from "@/components/shared/CategorySelector";

export interface RegisterFormProps {
  readonly defaultCategory?: ProfileCategory | "";
}

export function RegisterForm({ defaultCategory = "" }: RegisterFormProps) {
  const router = useRouter();
  const [category, setCategory] = useState<ProfileCategory | "">(defaultCategory);
  const [state, action, pending] = useActionState<AuthActionResult | null, FormData>(
    registerAction,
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
      {state?.ok && state.message ? <Alert tone="success">{state.message}</Alert> : null}
      {state?.error ? <Alert tone="error">{state.error.message}</Alert> : null}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <FormField id="reg-displayName" label="Display name" required error={fieldErrors?.displayName}>
          <TextInput id="reg-displayName" name="displayName" placeholder="Ali Haider" hasError={Boolean(fieldErrors?.displayName)} required />
        </FormField>
        <FormField id="reg-username" label="Username" required hint="3–30 chars: a-z, 0-9, -, _" error={fieldErrors?.username}>
          <TextInput id="reg-username" name="username" mono placeholder="ali-haider" hasError={Boolean(fieldErrors?.username)} required />
        </FormField>
      </div>
      <FormField id="reg-email" label="Email address" required error={fieldErrors?.email}>
        <TextInput id="reg-email" name="email" type="email" autoComplete="email" placeholder="you@university.edu" hasError={Boolean(fieldErrors?.email)} required />
      </FormField>
      <FormField id="reg-password" label="Password" required hint="At least 10 characters with a letter and a number." error={fieldErrors?.password}>
        <TextInput id="reg-password" name="password" type="password" autoComplete="new-password" hasError={Boolean(fieldErrors?.password)} required />
      </FormField>
      <CategorySelector value={category} onChange={setCategory} error={fieldErrors?.category} />
      <Button type="submit" variant="primary" loading={pending} className="w-full">
        Create account
      </Button>
    </form>
  );
}
