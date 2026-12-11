import { NextResponse, type NextRequest } from "next/server";
import {
  defaultRepoNotificationSettings,
  type RepoNotificationLogItem,
  type RepoNotificationSettings,
} from "@gituni/contracts";
import { getVerifiedUser } from "@/lib/supabase/server";
import { repoNotificationSettingsSchema } from "@/lib/notifications/validation";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });

  const { id } = await context.params;
  const { data: repo } = await supabase.from("repositories").select("id, full_name").eq("id", id).maybeSingle();
  if (!repo) return NextResponse.json({ code: "NOT_FOUND", message: "Repository not found." }, { status: 404 });

  const [{ data: settingsRow }, { data: logRows }, { data: smtpOk }] = await Promise.all([
    supabase.from("repo_notification_settings").select("*").eq("repository_id", id).maybeSingle(),
    supabase
      .from("repo_notification_logs")
      .select("id, repository_id, snapshot_id, commit_sha, branch, recipient_name, recipient_role, recipient_email, triggered_rules, is_test, status, error_message, sent_at")
      .eq("repository_id", id)
      .order("sent_at", { ascending: false })
      .limit(10),
    supabase.rpc("is_platform_email_configured"),
  ]);

  const settings: RepoNotificationSettings = (settingsRow as RepoNotificationSettings | null) ?? defaultRepoNotificationSettings(id);
  const logs = (logRows ?? []) as RepoNotificationLogItem[];

  return NextResponse.json({
    repositoryFullName: String(repo.full_name),
    smtpConfigured: smtpOk === true,
    settings,
    logs,
  });
}

export async function PUT(
  request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });

  const { id } = await context.params;
  const { data: repo } = await supabase.from("repositories").select("id").eq("id", id).maybeSingle();
  if (!repo) return NextResponse.json({ code: "NOT_FOUND", message: "Repository not found." }, { status: 404 });

  const raw = await request.json().catch(() => null);
  const parsed = repoNotificationSettingsSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message ?? "Invalid alert settings." },
      { status: 422 },
    );
  }

  const row = {
    repository_id: id,
    user_id: user.id,
    ...parsed.data,
    updated_at: new Date().toISOString(),
  };

  const { data: saved, error } = await supabase
    .from("repo_notification_settings")
    .upsert(row, { onConflict: "repository_id" })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ code: "SAVE_FAILED", message: "Could not save repository notification settings." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, settings: saved as RepoNotificationSettings });
}
