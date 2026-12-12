import type { NextRequest } from "next/server";
import { adminJsonResponse, requireAdminApi } from "@/lib/admin/guard";
import { fetchAdminEmailSettings, saveAdminEmailSettings } from "@/lib/admin/email-service";
import { adminEmailSettingsSchema } from "@/lib/notifications/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi(request, "api");
  if (!auth.ok) return auth.response;

  const res = await fetchAdminEmailSettings(auth.session);
  return res.ok ? adminJsonResponse(res.data) : res.response;
}

export async function PUT(request: NextRequest) {
  const auth = await requireAdminApi(request, "mutation");
  if (!auth.ok) return auth.response;

  const raw = await request.json().catch(() => null);
  const parsed = adminEmailSettingsSchema.safeParse(raw);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message ?? "Invalid email configuration.";
    return adminJsonResponse({ code: "VALIDATION_ERROR", message: firstMsg, requestId: auth.session.requestId }, 422);
  }

  const saved = await saveAdminEmailSettings(auth.session, parsed.data);
  if (!saved.ok) {
    return adminJsonResponse({ code: "VALIDATION_ERROR", message: saved.message, requestId: auth.session.requestId }, 422);
  }

  const refreshed = await fetchAdminEmailSettings(auth.session);
  return refreshed.ok ? adminJsonResponse(refreshed.data) : refreshed.response;
}
