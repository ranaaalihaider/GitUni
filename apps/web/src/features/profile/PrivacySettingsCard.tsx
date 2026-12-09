"use client";

import { useActionState } from "react";
import Link from "next/link";
import type { ProfileRecord } from "@gituni/contracts";
import { Shield } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Alert, Card } from "@/components/ui/Primitives";
import { signOutAction } from "@/features/auth/actions";
import { updatePrivacyAction, type ProfileActionResult } from "./actions";

export interface PrivacyFieldsProps {
  readonly profile: ProfileRecord;
}

function PrivacyCheckboxes({ profile }: PrivacyFieldsProps) {
  const isRecruiter = profile.category === "recruiter";
  return (
    <>
      <fieldset className="space-y-2 pt-2">
        <legend className="font-label text-label-lg text-on-surface">Public profile fields</legend>
        <label className="flex items-center gap-2.5 text-body-md text-on-surface">
          <input type="checkbox" name="shareSkills" defaultChecked={profile.share_skills} className="accent-secondary" />
          Show self-declared skills on my public profile
        </label>
        <label className="flex items-center gap-2.5 text-body-md text-on-surface">
          <input type="checkbox" name="shareGithub" defaultChecked={profile.share_github} className="accent-secondary" />
          Show connected GitHub username on my public profile
        </label>
        {profile.category === "student" ? (
          <label className="flex items-center gap-2.5 text-body-md text-on-surface">
            <input type="checkbox" name="shareUniversity" defaultChecked={profile.share_university} className="accent-secondary" />
            Show self-declared university affiliation on my public profile
          </label>
        ) : null}
      </fieldset>
      <div className="pt-3 border-t border-outline-variant">
        <label className={`flex items-start gap-2.5 text-body-md ${isRecruiter ? "opacity-60" : "text-on-surface"}`}>
          <input type="checkbox" name="leaderboardOptIn" defaultChecked={profile.leaderboard_opt_in} disabled={isRecruiter} className="mt-1 accent-secondary" />
          <span>
            <strong className="font-label">Opt in to role-based leaderboards (Phase 2)</strong>
            <span className="block text-body-sm text-on-surface-variant">
              {isRecruiter
                ? "Recruiter accounts are excluded from leaderboard rankings (FR2.7 / ER-24)."
                : `Eligible for the ${profile.category === "student" ? "Student" : "Developer"} Leaderboard.`}
            </span>
          </span>
        </label>
      </div>
    </>
  );
}

export interface PrivacySettingsCardProps {
  readonly profile: ProfileRecord;
}

export function PrivacySettingsCard({ profile }: PrivacySettingsCardProps) {
  const [state, action, pending] = useActionState<ProfileActionResult | null, FormData>(
    updatePrivacyAction,
    null
  );

  return (
    <Card className="p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-4">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-secondary" aria-hidden="true" />
          <h2 className="font-title text-title-lg text-on-surface">Privacy &amp; leaderboard preferences</h2>
        </div>
        {profile.username && profile.profile_visibility === "public" ? (
          <Link href={`/u/${profile.username}`} className="font-mono text-mono-sm text-secondary hover:underline">
            View /u/{profile.username}
          </Link>
        ) : null}
      </div>
      <form action={action} className="space-y-4">
        {state?.ok && state.message ? <Alert tone="success">{state.message}</Alert> : null}
        {state?.error ? <Alert tone="error">{state.error.message}</Alert> : null}
        <div className="space-y-2">
          <label htmlFor="privacy-visibility" className="font-label text-label-lg text-on-surface block">
            Public profile visibility
          </label>
          <select id="privacy-visibility" name="profileVisibility" defaultValue={profile.profile_visibility} className="w-full sm:w-72 h-10 px-3 rounded bg-surface border border-outline-variant font-body text-body-md text-on-surface">
            <option value="private">Private (default — hidden from public URL)</option>
            <option value="public">Public (visible at /u/{profile.username ?? "handle"})</option>
          </select>
        </div>
        <PrivacyCheckboxes profile={profile} />
        <Button type="submit" variant="primary" loading={pending}>Save privacy preferences</Button>
      </form>
      <div className="pt-4 border-t border-outline-variant flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-title text-title-md text-on-surface">Active sessions</p>
          <p className="font-body text-body-sm text-on-surface-variant">Revoke all signed-in devices immediately.</p>
        </div>
        <form action={signOutAction.bind(null, "global")}>
          <Button type="submit" variant="outline" size="sm">Sign out of all devices</Button>
        </form>
      </div>
    </Card>
  );
}
