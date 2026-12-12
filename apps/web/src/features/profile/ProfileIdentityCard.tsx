"use client";

import { useActionState, useState } from "react";
import type { ProfileRecord } from "@gituni/contracts";
import { Button } from "@/components/ui/Button";
import { FormField, TextInput } from "@/components/ui/FormField";
import { Alert, Card } from "@/components/ui/Primitives";
import { updateProfileAction, type ProfileActionResult } from "@/lib/profile/actions";

export interface ProfileIdentityCardProps {
  readonly email: string;
  readonly profile: ProfileRecord;
  readonly isAdmin?: boolean;
}

function SkillChipsInput({ initialSkills }: { readonly initialSkills: readonly string[] }) {
  const [skills, setSkills] = useState<string[]>([...initialSkills]);
  const [draft, setDraft] = useState("");

  function addDraft(raw: string) {
    const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length === 0) return;
    setSkills((prev) => {
      const next = [...prev];
      for (const p of parts) if (!next.includes(p) && next.length < 30) next.push(p);
      return next;
    });
    setDraft("");
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="prof-skills-input" className="font-label text-label-md text-on-surface">Self-declared skills</label>
        <span className="font-mono text-[11px] text-on-surface-variant">Up to 30 · Distinct from repo-verified skills</span>
      </div>
      <input type="hidden" name="skills" value={skills.join(", ")} />
      <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-md border border-outline-variant bg-surface">
        {skills.map((skill) => (
          <span key={skill} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-primary text-on-primary font-mono text-xs">
            {skill}
            <button type="button" aria-label={`Remove ${skill}`} onClick={() => setSkills((prev) => prev.filter((s) => s !== skill))} className="opacity-75 hover:opacity-100">×</button>
          </span>
        ))}
        <input
          id="prof-skills-input"
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addDraft(draft); } }}
          onBlur={() => addDraft(draft)}
          placeholder="Add skill and press Enter..."
          className="flex-1 min-w-[140px] border-0 bg-transparent p-1 font-mono text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-0"
        />
      </div>
    </div>
  );
}

function IdentityInputs({ profile, errors, isAdmin }: { readonly profile: ProfileRecord; readonly errors?: Readonly<Record<string, string>>; readonly isAdmin: boolean }) {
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
          <TextInput id="prof-headline" name="headline" defaultValue={profile.headline ?? ""} placeholder={isAdmin ? "Platform Administrator" : "Full-Stack TypeScript Engineer"} />
        </FormField>
        <FormField id="prof-location" label="Location" error={errors?.location}>
          <TextInput id="prof-location" name="location" defaultValue={profile.location ?? ""} placeholder="Islamabad, Pakistan" />
        </FormField>
      </div>
      {!isAdmin ? (
        <FormField id="prof-website" label="Website (https://)" error={errors?.websiteUrl}>
          <TextInput id="prof-website" name="websiteUrl" mono defaultValue={profile.website_url ?? ""} placeholder="https://your-portfolio.dev" />
        </FormField>
      ) : (
        <input type="hidden" name="websiteUrl" value={profile.website_url ?? ""} />
      )}
      <FormField id="prof-bio" label="Biography" hint="Up to 500 characters (plain text)." error={errors?.bio}>
        <textarea id="prof-bio" name="bio" rows={3} maxLength={500} defaultValue={profile.bio ?? ""} className="w-full p-3 rounded-md bg-surface border border-outline-variant font-body text-body-md text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none" />
      </FormField>
      {isAdmin ? <input type="hidden" name="skills" value="" /> : <SkillChipsInput initialSkills={profile.skills} />}
    </>
  );
}

export function ProfileIdentityCard({ email, profile, isAdmin = false }: ProfileIdentityCardProps) {
  const [state, action, pending] = useActionState<ProfileActionResult | null, FormData>(updateProfileAction, null);

  return (
    <Card className="p-6 space-y-5">
      <div id="profile-info" className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant pb-3.5 scroll-mt-20">
        <div>
          <h2 className="font-title text-title-md text-on-surface">Profile information</h2>
          <p className="font-body text-body-sm text-on-surface-variant">
            {isAdmin ? "Administrator display identity used in audit logs." : "Public identity and self-declared technical stack."}
          </p>
        </div>
        <span className="font-mono text-[11px] text-on-surface-variant">{email}</span>
      </div>
      <form action={action} className="space-y-4" noValidate>
        {state?.ok && state.message ? <Alert tone="success">{state.message}</Alert> : null}
        {state?.error ? <Alert tone="error">{state.error.message}</Alert> : null}
        <IdentityInputs profile={profile} errors={state?.error?.fieldErrors} isAdmin={isAdmin} />
        <div className="flex justify-end pt-2 border-t border-outline-variant">
          <Button type="submit" variant="primary" loading={pending}>Save profile</Button>
        </div>
      </form>
    </Card>
  );
}
