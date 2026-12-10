import { NextResponse, type NextRequest } from "next/server";
import { getVerifiedUser } from "@/lib/supabase/server";

const AVATAR_DATA_URL_RX = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_DATA_URL_CHARS = 280_000;

export async function POST(request: NextRequest) {
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as { avatarDataUrl?: unknown } | null;
  const dataUrl = typeof body?.avatarDataUrl === "string" ? body.avatarDataUrl.trim() : "";
  if (!AVATAR_DATA_URL_RX.test(dataUrl) || dataUrl.length > MAX_DATA_URL_CHARS) {
    return NextResponse.json(
      { code: "INVALID_AVATAR", message: "Please upload a valid PNG, JPG, or WebP image (auto-resized under 200 KB)." },
      { status: 400 },
    );
  }
  const { data, error } = await supabase
    .from("profiles")
    .update({ avatar_url: dataUrl })
    .eq("id", user.id)
    .select("avatar_url")
    .single();
  if (error || !data) {
    return NextResponse.json({ code: "UPDATE_FAILED", message: "Could not save profile picture." }, { status: 500 });
  }
  return NextResponse.json({ avatarUrl: data.avatar_url });
}

export async function DELETE() {
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });
  }
  const { error } = await supabase.from("profiles").update({ avatar_url: null }).eq("id", user.id);
  if (error) {
    return NextResponse.json({ code: "UPDATE_FAILED", message: "Could not remove profile picture." }, { status: 500 });
  }
  return NextResponse.json({ avatarUrl: null });
}
