import { NextResponse, type NextRequest } from "next/server";
import { repoNotificationSettingsSchema } from "@/lib/notifications/validation";
import {
  getRepoNotificationSettingsAndLogs,
  saveRepoNotificationSettings,
} from "@/lib/notifications/repo-notification-service";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  const res = await getRepoNotificationSettingsAndLogs(id);
  return NextResponse.json(res.body, { status: res.status });
}

export async function PUT(
  request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { id } = await context.params;
  const raw = await request.json().catch(() => null);
  const parsed = repoNotificationSettingsSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message ?? "Invalid alert settings." },
      { status: 422 },
    );
  }
  const res = await saveRepoNotificationSettings(id, parsed.data);
  return NextResponse.json(res.body, { status: res.status });
}
