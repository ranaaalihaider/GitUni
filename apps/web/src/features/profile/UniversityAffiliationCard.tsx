"use client";

import { useActionState } from "react";
import type { ProfileRecord, UniversityRecord } from "@gituni/contracts";
import { Button } from "@/components/ui/Button";
import { FormField, TextInput } from "@/components/ui/FormField";
import { Alert, Card } from "@/components/ui/Primitives";
import { updateUniversityAction, type ProfileActionResult } from "@/lib/profile/actions";

export interface UniversityAffiliationCardProps {
  readonly profile: ProfileRecord;
  readonly universities: readonly UniversityRecord[];
}

export function UniversityAffiliationCard({ profile, universities }: UniversityAffiliationCardProps) {
  const [state, action, pending] = useActionState<ProfileActionResult | null, FormData>(updateUniversityAction, null);
  if (profile.category !== "student") return null;

  return (
    <Card className="p-6 space-y-4">
      <div id="university" className="flex flex-wrap items-start justify-between gap-3 border-b border-outline-variant pb-3.5 scroll-mt-20">
        <div>
          <h2 className="font-title text-title-md text-on-surface">University affiliation</h2>
          <p className="font-body text-body-sm text-on-surface-variant">Used for opt-in university analytics and student discovery in Phase 2.</p>
        </div>
        <span className="font-mono text-[11px] px-2.5 py-1 rounded bg-warning-container text-on-warning-container border border-warning/35 font-semibold shrink-0">
          Self-declared · not verified
        </span>
      </div>
      <form action={action} className="space-y-4">
        {state?.ok && state.message ? <Alert tone="success">{state.message}</Alert> : null}
        {state?.error ? <Alert tone="error">{state.error.message}</Alert> : null}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField id="uni-select" label="Select university">
            <select id="uni-select" name="universityId" defaultValue={profile.university_id ?? ""} className="w-full h-10 px-3 rounded-md bg-surface border border-outline-variant font-body text-body-md text-on-surface">
              <option value="">No university selected</option>
              {universities.map((u) => (
                <option key={u.id} value={u.id}>{u.name}{u.country ? ` (${u.country})` : ""}</option>
              ))}
            </select>
          </FormField>
          <FormField id="uni-other" label="Add another university">
            <TextInput id="uni-other" name="otherUniversityName" placeholder="e.g., Example Institute of Technology" />
          </FormField>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline-variant">
          <span className="text-body-sm text-on-surface-variant">Optional: enter your institution if not listed above.</span>
          <Button type="submit" variant="primary" size="sm" loading={pending}>Update university</Button>
        </div>
      </form>
    </Card>
  );
}
