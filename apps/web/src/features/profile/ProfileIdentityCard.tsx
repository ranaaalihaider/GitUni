"use client";

import { useActionState } from "react";
import type { ProfileRecord } from "@gituni/contracts";
import { Button } from "@/components/ui/Button";
import { FormField, TextInput } from "@/components/ui/FormField";
import { Alert, Badge, Card } from "@/components/ui/Primitives";
import { updateProfileAction, type ProfileActionResult } from "./actions";

export interface ProfileIdentityCardProps {
  readonly email: string;
  readonly profile: ProfileRecord;
}

function IdentityInputs(props: {
  readonly profile: ProfileRecord;
  readonly errors?: Readonly<Record<string, string>>;
}) {
  const { profile, errors } = props;
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <FormField id="prof-displayName" label="Display name" required error={errors?.displayName}>
          <TextInput id="prof-displayName" name="displayName" defaultValue={profile.display_name ?? ""} required />
        </FormField>
        <FormField id="prof-username" label="Username" required error={errors?.username}>
          <TextInput id="prof-username" name="username" mono defaultValue={profile.username ?? ""} required />
        </FormField>
        <FormField id="prof-headline" label="Headline" error={errors?.headline}>
          <TextInput id="prof-headline" name="headline" defaultValue={profile.headline ?? ""} placeholder="Full-Stack TypeScript Engineer" />
        </FormField>
        <FormField id="prof-location" label="Location" error={errors?.location}>
          <TextInput id="prof-location" name="location" defaultValue={profile.location ?? ""} placeholder="Islamabad, Pakistan" />
        </FormField>
      </div>
      <FormField id="prof-website" label="Website (https://)" error={errors?.websiteUrl}>
        <TextInput id="prof-website" name="websiteUrl" mono defaultValue={profile.website_url ?? ""} placeholder="https://your-portfolio.dev" />
      </FormField>
      <FormField id="prof-bio" label="Biography" hint="Up to 500 characters (plain text)." error={errors?.bio}>
        <textarea id="prof-bio" name="bio" rows={3} maxLength={500} defaultValue={profile.bio ?? ""} className="w-full p-3 rounded bg-surface border border-outline-variant font-body text-body-md text-on-surface focus:border-secondary focus:ring-1 focus:ring-secondary focus:outline-none" />
      </FormField>
      <FormField id="prof-skills" label="Self-declared skills" hint="Comma-separated (up to 30). Always distinguished from repository-verified skills.">
        <TextInput id="prof-skills" name="skills" defaultValue={profile.skills.join(", ")} placeholder="Next.js, TypeScript, PostgreSQL" />
      </FormField>
    </>
  );
}

export function ProfileIdentityCard({ email, profile }: ProfileIdentityCardProps) {
  const [state, action, pending] = useActionState<ProfileActionResult | null, FormData>(
    updateProfileAction,
    null
  );

  return (
    <Card className="p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant pb-4">
        <div>
          <h2 className="font-title text-title-lg text-on-surface">Profile information</h2>
          <p className="font-body text-body-sm text-on-surface-variant">{email}</p>
        </div>
        {profile.category ? (
          <Badge tone="secondary" className="capitalize">{profile.category} · fixed category</Badge>
        ) : null}
      </div>
      <form action={action} className="space-y-4" noValidate>
        {state?.ok && state.message ? <Alert tone="success">{state.message}</Alert> : null}
        {state?.error ? <Alert tone="error">{state.error.message}</Alert> : null}
        <IdentityInputs profile={profile} errors={state?.error?.fieldErrors} />
        <div className="flex justify-end">
          <Button type="submit" variant="primary" loading={pending}>Save profile</Button>
        </div>
      </form>
    </Card>
  );
}
