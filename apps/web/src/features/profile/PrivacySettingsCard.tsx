"use client";

import { useActionState } from "react";
import Link from "next/link";
import type { ProfileRecord } from "@gituni/contracts";
import { Shield } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Alert, Card } from "@/components/ui/Primitives";
import { signOutAction } from "@/lib/auth/actions";
import { updatePrivacyAction, type ProfileActionResult } from "@/lib/profile/actions";

export interface PrivacyFieldsProps {
  readonly profile: ProfileRecord;
}

function PrivacyCheckboxes({ profile }: PrivacyFieldsProps) {
  const isRecruiter = profile.category === "recruiter";
  return (
    <div className="flex flex-col divide-y divide-outline-variant border border-outline-variant rounded-md bg-surface overflow-hidden">
      <label className="px-4 py-3 flex items-center justify-between gap-4 cursor-pointer text-xs font-medium text-on-surface">
        <span>Show self-declared skills on my public profile</span>
        <input type="checkbox" name="shareSkills" defaultChecked={profile.share_skills} className="accent-primary" />
      </label>
      <label className="px-4 py-3 flex items-center justify-between gap-4 cursor-pointer text-xs font-medium text-on-surface">
        <span>Show connected GitHub username on my public profile</span>
        <input type="checkbox" name="shareGithub" defaultChecked={profile.share_github} className="accent-primary" />
      </label>
      {profile.category === "student" ? (
        <label className="px-4 py-3 flex items-center justify-between gap-4 cursor-pointer text-xs font-medium text-on-surface">
          <span>Show self-declared university affiliation on my public profile</span>
          <input type="checkbox" name="shareUniversity" defaultChecked={profile.share_university} className="accent-primary" />
        </label>
      ) : null}
      <label className={`px-4 py-3 flex items-center justify-between gap-4 cursor-pointer bg-secondary-container/45 ${isRecruiter ? "opacity-60" : ""}`}>
        <div>
          <span className="text-xs font-semibold text-on-surface block">Opt in to role-based leaderboards (Phase 2)</span>
          <span className="text-[11px] text-on-surface-variant">
            {isRecruiter ? "Recruiter accounts are excluded from leaderboard rankings." : `Eligible for the ${profile.category === "student" ? "Student" : "Developer"} Leaderboard.`}
          </span>
        </div>
        <input type="checkbox" name="leaderboardOptIn" defaultChecked={profile.leaderboard_opt_in} disabled={isRecruiter} className="accent-primary" />
      </label>
    </div>
  );
}

export interface PrivacySettingsCardProps {
  readonly profile: ProfileRecord;
}

export function PrivacySettingsCard({ profile }: PrivacySettingsCardProps) {
  const [state, action, pending] = useActionState<ProfileActionResult | null, FormData>(updatePrivacyAction, null);

  return (
    <Card className="p-6 space-y-5">
      <div id="privacy" className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-3.5 scroll-mt-20">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-primary" aria-hidden="true" />
          <h2 className="font-title text-title-md text-on-surface">Privacy &amp; leaderboard preferences</h2>
        </div>
        {profile.username && profile.profile_visibility === "public" ? (
          <Link href={`/u/${profile.username}`} className="font-mono text-mono-sm text-primary hover:underline">
            View /u/{profile.username}
          </Link>
        ) : null}
      </div>
      <form action={action} className="space-y-4">
        {state?.ok && state.message ? <Alert tone="success">{state.message}</Alert> : null}
        {state?.error ? <Alert tone="error">{state.error.message}</Alert> : null}
        <div className="space-y-1.5">
          <label htmlFor="privacy-visibility" className="font-label text-label-md text-on-surface block">Public profile visibility</label>
          <select id="privacy-visibility" name="profileVisibility" defaultValue={profile.profile_visibility} className="w-full max-w-sm h-10 px-3 rounded-md bg-surface border border-outline-variant font-body text-body-md text-on-surface">
            <option value="private">Private (default — hidden from public URL)</option>
            <option value="public">Public (visible at /u/{profile.username ?? "handle"})</option>
          </select>
        </div>
        <PrivacyCheckboxes profile={profile} />
        <Button type="submit" variant="primary" size="sm" loading={pending}>Save privacy preferences</Button>
      </form>
      <div className="pt-4 border-t border-outline-variant flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-title text-title-sm text-on-surface">Active sessions</p>
          <p className="font-body text-body-sm text-on-surface-variant">Revoke all signed-in devices immediately.</p>
        </div>
        <form action={signOutAction.bind(null, "global")}>
          <button type="submit" className="h-9 px-4 rounded-md border border-error/35 bg-error-container/75 text-on-error-container text-xs font-semibold hover:bg-error hover:text-on-error transition-colors">
            Sign out of all devices
          </button>
        </form>
      </div>
    </Card>
  );
}
