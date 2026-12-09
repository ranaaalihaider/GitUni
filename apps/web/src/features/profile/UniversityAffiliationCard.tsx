"use client";

import { useActionState } from "react";
import type { ProfileRecord, UniversityRecord } from "@gituni/contracts";
import { Button } from "@/components/ui/Button";
import { FormField, TextInput } from "@/components/ui/FormField";
import { Alert, Badge, Card } from "@/components/ui/Primitives";
import { updateUniversityAction, type ProfileActionResult } from "./actions";

export interface UniversityAffiliationCardProps {
  readonly profile: ProfileRecord;
  readonly universities: readonly UniversityRecord[];
}

export function UniversityAffiliationCard({
  profile,
  universities,
}: UniversityAffiliationCardProps) {
  const [state, action, pending] = useActionState<ProfileActionResult | null, FormData>(
    updateUniversityAction,
    null
  );
  if (profile.category !== "student") return null;

  return (
    <Card className="p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-4">
        <div>
          <h2 className="font-title text-title-lg text-on-surface">University affiliation</h2>
          <p className="font-body text-body-sm text-on-surface-variant">
            Used for opt-in university analytics and student discovery in Phase 2.
          </p>
        </div>
        <Badge tone="warning">Self-declared · not verified</Badge>
      </div>
      <form action={action} className="space-y-4">
        {state?.ok && state.message ? <Alert tone="success">{state.message}</Alert> : null}
        {state?.error ? <Alert tone="error">{state.error.message}</Alert> : null}
        <FormField id="uni-select" label="Select university">
          <select id="uni-select" name="universityId" defaultValue={profile.university_id ?? ""} className="w-full h-10 px-3 rounded bg-surface border border-outline-variant font-body text-body-md text-on-surface">
            <option value="">No university selected</option>
            {universities.map((u) => (
              <option key={u.id} value={u.id}>{u.name}{u.country ? ` (${u.country})` : ""}</option>
            ))}
          </select>
        </FormField>
        <FormField id="uni-other" label="Add another university" hint="Optional: enter your institution if not listed above.">
          <TextInput id="uni-other" name="otherUniversityName" placeholder="e.g., Example Institute of Technology" />
        </FormField>
        <div className="flex justify-end">
          <Button type="submit" variant="outline" loading={pending}>Update university</Button>
        </div>
      </form>
    </Card>
  );
}
