import "server-only";
import type {
  ProfileRecord,
  PublicProfileRecord,
  UniversityRecord,
} from "@gituni/contracts";
import { cache } from "react";
import { createServerSupabaseClient, getVerifiedUser } from "@/lib/supabase/server";

// Cached per server render: layout + page reuse the same profile query.
export const getAuthenticatedProfile = cache(async (): Promise<{
  readonly userId: string;
  readonly email: string;
  readonly profile: ProfileRecord;
} | null> => {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return null;

  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!data) return null;
  return {
    userId: user.id,
    email: user.email ?? "",
    profile: data as ProfileRecord,
  };
});

export async function listUniversities(): Promise<readonly UniversityRecord[]> {
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("universities")
    .select("id, name, country, is_user_submitted, verified")
    .order("name", { ascending: true });

  return (data ?? []) as UniversityRecord[];
}

export async function getPublicProfileByUsername(
  username: string
): Promise<PublicProfileRecord | null> {
  const cleaned = username.trim().toLowerCase();
  if (!cleaned) return null;
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("public_profiles")
    .select("*")
    .eq("username", cleaned)
    .maybeSingle();

  return (data as PublicProfileRecord | null) ?? null;
}
