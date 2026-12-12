import { createServerSupabaseClient, getVerifiedUser } from "@/lib/supabase/server";
import { mapDbError } from "@/lib/errors/safe-errors";
import type { privacyUpdateSchema, profileUpdateSchema } from "@/lib/validation/profile";
import type { z } from "zod";

type Supabase = Awaited<ReturnType<typeof createServerSupabaseClient>>;
type ProfileUpdate = z.infer<typeof profileUpdateSchema>;
type PrivacyUpdate = z.infer<typeof privacyUpdateSchema>;

export interface ProfileContext {
  readonly supabase: Supabase;
  readonly userId: string;
}

export type ProfileFailure = { readonly ok: false; readonly status: number; readonly body: Record<string, unknown> };
export type ProfileAuth = { readonly ok: true; readonly ctx: ProfileContext } | ProfileFailure;
export type ProfileResult = { readonly ok: true; readonly profile: unknown } | ProfileFailure;
export type AvatarResult = { readonly ok: true; readonly avatarUrl: string | null } | ProfileFailure;

function failure(status: number, code: string, message: string): ProfileFailure {
  return { ok: false, status, body: { code, message } };
}

export async function authenticateProfileUser(): Promise<ProfileAuth> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return failure(401, "UNAUTHORIZED", "Authentication required.");
  return { ok: true, ctx: { supabase: supabase as Supabase, userId: user.id } };
}

export async function fetchOwnProfile(ctx: ProfileContext): Promise<ProfileResult> {
  const { data, error } = await ctx.supabase.from("profiles").select("*").eq("id", ctx.userId).maybeSingle();
  if (error || !data) return failure(403, "FORBIDDEN", "Profile unavailable or account disabled.");
  return { ok: true, profile: data };
}

export async function updateOwnProfile(ctx: ProfileContext, p: ProfileUpdate): Promise<ProfileResult> {
  const { data, error } = await ctx.supabase
    .from("profiles")
    .update({
      username: p.username,
      display_name: p.displayName,
      headline: p.headline,
      location: p.location,
      bio: p.bio,
      website_url: p.websiteUrl,
      skills: p.skills,
    })
    .eq("id", ctx.userId)
    .select("*")
    .single();
  if (error) {
    return { ok: false, status: error.code === "23505" ? 409 : 403, body: { ...mapDbError("PATCH /api/profile", error.code, error.message) } };
  }
  return { ok: true, profile: data };
}

export async function updateOwnPrivacy(ctx: ProfileContext, p: PrivacyUpdate): Promise<ProfileResult> {
  const { data: current } = await ctx.supabase.from("profiles").select("category").eq("id", ctx.userId).single();
  if (p.leaderboardOptIn && current?.category === "recruiter") {
    return failure(403, "RECRUITER_NOT_ELIGIBLE", "Recruiter accounts are excluded from leaderboard rankings.");
  }
  const { data, error } = await ctx.supabase
    .from("profiles")
    .update({
      profile_visibility: p.profileVisibility,
      share_university: p.shareUniversity,
      share_github: p.shareGithub,
      share_skills: p.shareSkills,
      leaderboard_opt_in: p.leaderboardOptIn,
    })
    .eq("id", ctx.userId)
    .select("*")
    .single();
  if (error) {
    return { ok: false, status: 403, body: { ...mapDbError("PATCH /api/profile privacy", error.code, error.message) } };
  }
  return { ok: true, profile: data };
}

export async function saveAvatar(ctx: ProfileContext, dataUrl: string): Promise<AvatarResult> {
  const { data, error } = await ctx.supabase.from("profiles").update({ avatar_url: dataUrl }).eq("id", ctx.userId).select("avatar_url").single();
  if (error || !data) return failure(500, "UPDATE_FAILED", "Could not save profile picture.");
  return { ok: true, avatarUrl: data.avatar_url };
}

export async function removeAvatar(ctx: ProfileContext): Promise<AvatarResult> {
  const { error } = await ctx.supabase.from("profiles").update({ avatar_url: null }).eq("id", ctx.userId);
  if (error) return failure(500, "UPDATE_FAILED", "Could not remove profile picture.");
  return { ok: true, avatarUrl: null };
}
