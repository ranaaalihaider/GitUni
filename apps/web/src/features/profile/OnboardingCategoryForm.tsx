"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { ProfileCategory, ProfileRecord, UniversityRecord } from "@gituni/contracts";
import { Button } from "@/components/ui/Button";
import { FormField, TextInput } from "@/components/ui/FormField";
import { Alert } from "@/components/ui/Primitives";
import { CategorySelector } from "@/components/shared/CategorySelector";
import { completeOnboardingAction, type ProfileActionResult } from "@/lib/profile/actions";

export interface OnboardingCategoryFormProps {
  readonly profile: ProfileRecord;
  readonly universities: readonly UniversityRecord[];
}

export function OnboardingCategoryForm({
  profile,
  universities,
}: OnboardingCategoryFormProps) {
  const router = useRouter();
  const [category, setCategory] = useState<ProfileCategory | "">(profile.category ?? "");
  const [state, action, pending] = useActionState<ProfileActionResult | null, FormData>(
    completeOnboardingAction,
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
    <form action={action} className="space-y-5" noValidate>
      {state?.error ? <Alert tone="error">{state.error.message}</Alert> : null}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <FormField id="onb-displayName" label="Display name" required error={fieldErrors?.displayName}>
          <TextInput id="onb-displayName" name="displayName" defaultValue={profile.display_name ?? ""} placeholder="Your full name" required />
        </FormField>
        <FormField id="onb-username" label="Unique username" required hint="3–30 chars: lowercase a-z, 0-9, -, _" error={fieldErrors?.username}>
          <TextInput id="onb-username" name="username" mono defaultValue={profile.username ?? ""} placeholder="your-handle" required />
        </FormField>
      </div>
      <CategorySelector value={category} onChange={setCategory} error={fieldErrors?.category} />
      {category === "student" ? (
        <div className="space-y-3 p-4 rounded bg-surface border border-outline-variant">
          <FormField id="onb-university" label="University affiliation (optional)" hint="Self-declared — not verified institutional enrollment.">
            <select id="onb-university" name="universityId" defaultValue={profile.university_id ?? ""} className="w-full h-10 px-3 rounded bg-surface-container-lowest border border-outline-variant font-body text-body-md text-on-surface">
              <option value="">Select a university…</option>
              {universities.map((u) => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
          </FormField>
          <FormField id="onb-otherUni" label="Or enter another university">
            <TextInput id="onb-otherUni" name="otherUniversityName" placeholder="If not listed above" />
          </FormField>
        </div>
      ) : null}
      <Button type="submit" variant="primary" loading={pending} className="w-full">
        Continue to GitHub connection
      </Button>
    </form>
  );
}
