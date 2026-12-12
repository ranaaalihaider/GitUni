import { NextResponse, type NextRequest } from "next/server";
import { authenticateProfileUser, removeAvatar, saveAvatar } from "@/lib/profile/service";

const AVATAR_DATA_URL_RX = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_DATA_URL_CHARS = 280_000;

export async function POST(request: NextRequest) {
  const auth = await authenticateProfileUser();
  if (!auth.ok) return NextResponse.json(auth.body, { status: auth.status });
  const body = (await request.json().catch(() => null)) as { avatarDataUrl?: unknown } | null;
  const dataUrl = typeof body?.avatarDataUrl === "string" ? body.avatarDataUrl.trim() : "";
  if (!AVATAR_DATA_URL_RX.test(dataUrl) || dataUrl.length > MAX_DATA_URL_CHARS) {
    return NextResponse.json(
      { code: "INVALID_AVATAR", message: "Please upload a valid PNG, JPG, or WebP image (auto-resized under 200 KB)." },
      { status: 400 },
    );
  }
  const result = await saveAvatar(auth.ctx, dataUrl);
  if (!result.ok) return NextResponse.json(result.body, { status: result.status });
  return NextResponse.json({ avatarUrl: result.avatarUrl });
}

export async function DELETE() {
  const auth = await authenticateProfileUser();
  if (!auth.ok) return NextResponse.json(auth.body, { status: auth.status });
  const result = await removeAvatar(auth.ctx);
  if (!result.ok) return NextResponse.json(result.body, { status: result.status });
  return NextResponse.json({ avatarUrl: null });
}
