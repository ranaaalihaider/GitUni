import { NextResponse, type NextRequest } from "next/server";
import { getVerifiedUser } from "@/lib/supabase/server";
import { privacyUpdateSchema, profileUpdateSchema } from "@/lib/validation/profile";
import { mapDbError, zodToSafeError } from "@/lib/errors/safe-errors";

export async function GET() {
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return NextResponse.json(
      { code: "UNAUTHORIZED", message: "Authentication required." },
      { status: 401 }
    );
  }
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (error || !data) {
    return NextResponse.json(
      { code: "FORBIDDEN", message: "Profile unavailable or account disabled." },
      { status: 403 }
    );
  }
  return NextResponse.json({ profile: data });
}

export async function PATCH(request: NextRequest) {
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return NextResponse.json(
      { code: "UNAUTHORIZED", message: "Authentication required." },
      { status: 401 }
    );
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { code: "INVALID_BODY", message: "Expected a JSON object." },
      { status: 400 }
    );
  }
  if ("id" in body && body.id !== user.id) {
    return NextResponse.json(
      { code: "FORBIDDEN", message: "Cannot modify another user's profile." },
      { status: 403 }
    );
  }
  if ("leaderboardOptIn" in body || "profileVisibility" in body) {
    return handlePrivacyPatch(supabase, user.id, body);
  }
  const parsed = profileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(zodToSafeError(parsed.error), { status: 400 });
  }
  const p = parsed.data;
  const { data, error } = await supabase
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
    .eq("id", user.id)
    .select("*")
    .single();
  if (error) {
    return NextResponse.json(mapDbError("PATCH /api/profile", error.code, error.message), {
      status: error.code === "23505" ? 409 : 403,
    });
  }
  return NextResponse.json({ profile: data });
}

async function handlePrivacyPatch(
  supabase: Awaited<ReturnType<typeof getVerifiedUser>>["supabase"],
  userId: string,
  body: Record<string, unknown>
) {
  const parsed = privacyUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(zodToSafeError(parsed.error), { status: 400 });
  }
  const { data: current } = await supabase
    .from("profiles")
    .select("category")
    .eq("id", userId)
    .single();
  if (parsed.data.leaderboardOptIn && current?.category === "recruiter") {
    return NextResponse.json(
      {
        code: "RECRUITER_NOT_ELIGIBLE",
        message: "Recruiter accounts are excluded from leaderboard rankings.",
      },
      { status: 403 }
    );
  }
  const { data, error } = await supabase
    .from("profiles")
    .update({
      profile_visibility: parsed.data.profileVisibility,
      share_university: parsed.data.shareUniversity,
      share_github: parsed.data.shareGithub,
      share_skills: parsed.data.shareSkills,
      leaderboard_opt_in: parsed.data.leaderboardOptIn,
    })
    .eq("id", userId)
    .select("*")
    .single();
  if (error) {
    return NextResponse.json(mapDbError("PATCH /api/profile privacy", error.code, error.message), {
      status: 403,
    });
  }
  return NextResponse.json({ profile: data });
}
