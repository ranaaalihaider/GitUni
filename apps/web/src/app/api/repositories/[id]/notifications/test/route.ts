import { NextResponse, type NextRequest } from "next/server";
import { sendTestRepoNotificationReport } from "@/lib/notifications/repo-notification-service";

export const dynamic = "force-dynamic";

export async function POST(
  _request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  const res = await sendTestRepoNotificationReport(id);
  return NextResponse.json(res.body, { status: res.status });
}
