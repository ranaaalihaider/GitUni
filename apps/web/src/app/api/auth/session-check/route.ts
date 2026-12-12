import { NextResponse } from "next/server";
import { checkSession } from "@/lib/auth/session";

export async function GET() {
  const result = await checkSession();
  if (!result.ok) {
    return NextResponse.json({ code: result.code, message: result.message }, { status: result.status });
  }
  return NextResponse.json({ authenticated: true, userId: result.userId, emailVerified: result.emailVerified });
}
