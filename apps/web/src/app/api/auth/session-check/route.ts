import { NextResponse } from "next/server";
import { getVerifiedUser } from "@/lib/supabase/server";

export async function GET() {
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return NextResponse.json(
      { code: "UNAUTHORIZED", message: "Authentication required." },
      { status: 401 }
    );
  }
  const { data: status } = await supabase.rpc("get_my_account_status");
  if (status === "disabled") {
    return NextResponse.json(
      { code: "ACCOUNT_DISABLED", message: "Account is disabled." },
      { status: 403 }
    );
  }
  return NextResponse.json({
    authenticated: true,
    userId: user.id,
    emailVerified: Boolean(user.email_confirmed_at),
  });
}
