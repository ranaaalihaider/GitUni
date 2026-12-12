import { NextResponse, type NextRequest } from "next/server";
import { privacyUpdateSchema, profileUpdateSchema } from "@/lib/validation/profile";
import { zodToSafeError } from "@/lib/errors/safe-errors";
import {
  authenticateProfileUser,
  fetchOwnProfile,
  updateOwnPrivacy,
  updateOwnProfile,
  type ProfileContext,
  type ProfileResult,
} from "@/lib/profile/service";

function toResponse(result: ProfileResult) {
  if (!result.ok) return NextResponse.json(result.body, { status: result.status });
  return NextResponse.json({ profile: result.profile });
}

export async function GET() {
  const auth = await authenticateProfileUser();
  if (!auth.ok) return NextResponse.json(auth.body, { status: auth.status });
  return toResponse(await fetchOwnProfile(auth.ctx));
}

export async function PATCH(request: NextRequest) {
  const auth = await authenticateProfileUser();
  if (!auth.ok) return NextResponse.json(auth.body, { status: auth.status });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ code: "INVALID_BODY", message: "Expected a JSON object." }, { status: 400 });
  }
  if ("id" in body && body.id !== auth.ctx.userId) {
    return NextResponse.json({ code: "FORBIDDEN", message: "Cannot modify another user's profile." }, { status: 403 });
  }
  if ("leaderboardOptIn" in body || "profileVisibility" in body) {
    return handlePrivacyPatch(auth.ctx, body);
  }
  const parsed = profileUpdateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json(zodToSafeError(parsed.error), { status: 400 });
  return toResponse(await updateOwnProfile(auth.ctx, parsed.data));
}

async function handlePrivacyPatch(ctx: ProfileContext, body: Record<string, unknown>) {
  const parsed = privacyUpdateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json(zodToSafeError(parsed.error), { status: 400 });
  return toResponse(await updateOwnPrivacy(ctx, parsed.data));
}
