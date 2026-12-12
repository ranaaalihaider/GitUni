"use server";

import { revalidatePath } from "next/cache";
import type { SafeErrorResponse } from "@gituni/contracts";
import { getVerifiedUser } from "@/lib/supabase/server";
import {
  onboardingSchema,
  parseSkillsInput,
  privacyUpdateSchema,
  profileUpdateSchema,
  universityUpdateSchema,
} from "@/lib/validation/profile";
import { mapDbError, zodToSafeError } from "@/lib/errors/safe-errors";

export interface ProfileActionResult {
  readonly ok: boolean;
  readonly message?: string;
  readonly error?: SafeErrorResponse;
  readonly redirectTo?: string;
}

async function resolveUniversityId(
  supabase: Awaited<ReturnType<typeof getVerifiedUser>>["supabase"],
  selectedId: string | null | undefined,
  otherName: string | undefined
): Promise<{ readonly id: string | null; readonly error?: SafeErrorResponse }> {
  const trimmedOther = otherName?.trim() ?? "";
  if (trimmedOther.length >= 2) {
    const { data: existing } = await supabase
      .from("universities")
      .select("id")
      .ilike("name", trimmedOther)
      .maybeSingle();
    if (existing?.id) return { id: existing.id as string };
    const { data: inserted, error } = await supabase
      .from("universities")
      .insert({ name: trimmedOther, is_user_submitted: true, verified: false })
      .select("id")
      .single();
    if (error || !inserted) {
      return { id: null, error: mapDbError("resolveUniversityId", error?.code, error?.message) };
    }
    return { id: inserted.id as string };
  }
  return { id: selectedId || null };
}

export async function completeOnboardingAction(
  _prev: ProfileActionResult | null,
  formData: FormData
): Promise<ProfileActionResult> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in required." } };
  }
  const parsed = onboardingSchema.safeParse({
    username: formData.get("username"),
    displayName: formData.get("displayName"),
    category: formData.get("category"),
    universityId: formData.get("universityId") || null,
    otherUniversityName: formData.get("otherUniversityName") || "",
  });
  if (!parsed.success) return { ok: false, error: zodToSafeError(parsed.error) };

  const { username, displayName, category, universityId, otherUniversityName } = parsed.data;
  const uni =
    category === "student"
      ? await resolveUniversityId(supabase, universityId, otherUniversityName)
      : { id: null };
  if (uni.error) return { ok: false, error: uni.error };

  const { error } = await supabase
    .from("profiles")
    .update({
      username,
      display_name: displayName,
      category,
      university_id: uni.id,
      onboarding_completed: true,
    })
    .eq("id", user.id);

  if (error) return { ok: false, error: mapDbError("completeOnboarding", error.code, error.message) };
  revalidatePath("/settings/profile");
  return { ok: true, redirectTo: "/onboarding/connect-github" };
}

export async function updateProfileAction(
  _prev: ProfileActionResult | null,
  formData: FormData
): Promise<ProfileActionResult> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in required." } };
  }
  const rawSkills = String(formData.get("skills") ?? "");
  const parsed = profileUpdateSchema.safeParse({
    username: formData.get("username"),
    displayName: formData.get("displayName"),
    headline: formData.get("headline") ?? "",
    location: formData.get("location") ?? "",
    bio: formData.get("bio") ?? "",
    websiteUrl: formData.get("websiteUrl") ?? "",
    skills: parseSkillsInput(rawSkills),
  });
  if (!parsed.success) return { ok: false, error: zodToSafeError(parsed.error) };

  const { username, displayName, headline, location, bio, websiteUrl, skills } = parsed.data;
  const { error } = await supabase
    .from("profiles")
    .update({
      username,
      display_name: displayName,
      headline,
      location,
      bio,
      website_url: websiteUrl,
      skills,
    })
    .eq("id", user.id);

  if (error) return { ok: false, error: mapDbError("updateProfile", error.code, error.message) };
  revalidatePath("/settings/profile");
  revalidatePath(`/u/${username}`);
  return { ok: true, message: "Profile changes saved." };
}

export async function updateUniversityAction(
  _prev: ProfileActionResult | null,
  formData: FormData
): Promise<ProfileActionResult> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in required." } };
  }
  const { data: current } = await supabase
    .from("profiles")
    .select("category")
    .eq("id", user.id)
    .single();
  if (current?.category !== "student") {
    return {
      ok: false,
      error: {
        code: "FORBIDDEN",
        message: "University affiliation is available only for Student profiles.",
      },
    };
  }
  const parsed = universityUpdateSchema.safeParse({
    universityId: formData.get("universityId") || null,
    otherUniversityName: formData.get("otherUniversityName") || "",
  });
  if (!parsed.success) return { ok: false, error: zodToSafeError(parsed.error) };

  const uni = await resolveUniversityId(
    supabase,
    parsed.data.universityId,
    parsed.data.otherUniversityName
  );
  if (uni.error) return { ok: false, error: uni.error };

  const { error } = await supabase
    .from("profiles")
    .update({ university_id: uni.id })
    .eq("id", user.id);

  if (error) return { ok: false, error: mapDbError("updateUniversity", error.code, error.message) };
  revalidatePath("/settings/profile");
  return { ok: true, message: "Self-declared university affiliation updated." };
}

export async function updatePrivacyAction(
  _prev: ProfileActionResult | null,
  formData: FormData
): Promise<ProfileActionResult> {
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return { ok: false, error: { code: "UNAUTHORIZED", message: "Sign in required." } };
  }
  const parsed = privacyUpdateSchema.safeParse({
    profileVisibility: formData.get("profileVisibility"),
    shareUniversity: formData.get("shareUniversity") === "on",
    shareGithub: formData.get("shareGithub") === "on",
    shareSkills: formData.get("shareSkills") === "on",
    leaderboardOptIn: formData.get("leaderboardOptIn") === "on",
  });
  if (!parsed.success) return { ok: false, error: zodToSafeError(parsed.error) };

  const { data: current } = await supabase
    .from("profiles")
    .select("category, username")
    .eq("id", user.id)
    .single();

  if (parsed.data.leaderboardOptIn && current?.category === "recruiter") {
    return {
      ok: false,
      error: {
        code: "RECRUITER_NOT_ELIGIBLE",
        message: "Recruiter accounts are excluded from leaderboard rankings.",
      },
    };
  }

  const { error } = await supabase
    .from("profiles")
    .update({
      profile_visibility: parsed.data.profileVisibility,
      share_university: parsed.data.shareUniversity,
      share_github: parsed.data.shareGithub,
      share_skills: parsed.data.shareSkills,
      leaderboard_opt_in: parsed.data.leaderboardOptIn,
    })
    .eq("id", user.id);

  if (error) return { ok: false, error: mapDbError("updatePrivacy", error.code, error.message) };
  revalidatePath("/settings/profile");
  if (current?.username) revalidatePath(`/u/${current.username}`);
  return { ok: true, message: "Privacy and leaderboard preferences updated." };
}
