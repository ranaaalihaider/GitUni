import { NextResponse } from "next/server";
import { getVerifiedUser } from "@/lib/supabase/server";
import { disconnectGitHubConnection } from "@/lib/github/connection-store";

export async function POST() {
  const { user } = await getVerifiedUser();
  if (!user) {
    return NextResponse.json(
      { code: "UNAUTHORIZED", message: "Authentication required." },
      { status: 401 }
    );
  }
  await disconnectGitHubConnection(user.id);
  return NextResponse.json({
    ok: true,
    message: "GitHub disconnected. Previously completed analysis snapshots were preserved.",
  });
}
