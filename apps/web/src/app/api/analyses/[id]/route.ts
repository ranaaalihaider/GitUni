import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getVerifiedUser } from "@/lib/supabase/server";
import { createServiceSupabaseClient } from "@/lib/supabase/admin";
import { getQualityBadgesByJobIds } from "@/features/quality/service";

const uuidSchema = z.string().uuid();

interface DeleteRpcResult {
  readonly deleted?: boolean;
  readonly repository_id?: string | null;
  readonly gnn_export_path?: string | null;
}

export async function GET(
  _request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { supabase, user } = await getVerifiedUser();
  if (!user) return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ code: "INVALID_ID", message: "Invalid analysis ID." }, { status: 400 });
  }

  const { data: job } = await supabase
    .from("analysis_jobs")
    .select("id, status, stage, progress, failure_message, finished_at")
    .eq("id", id)
    .maybeSingle();

  if (!job) return NextResponse.json({ code: "NOT_FOUND", message: "Analysis job not found." }, { status: 404 });
  let qualityBadge = null;
  if (job.status === "completed") {
    const badges = await getQualityBadgesByJobIds([id]).catch(() => ({} as Record<string, unknown>));
    qualityBadge = badges[id] ?? null;
  }
  return NextResponse.json({ ...job, qualityBadge }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(
  _request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });
  }
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ code: "INVALID_ID", message: "Invalid analysis ID." }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("delete_analysis_commit_data", { p_id: id });
  const result = (data ?? {}) as DeleteRpcResult;
  if (error || !result.deleted) {
    return NextResponse.json({ code: "NOT_FOUND", message: "Commit analysis not found or already deleted." }, { status: 404 });
  }

  if (result.gnn_export_path) {
    const admin = createServiceSupabaseClient();
    await admin.storage.from("gnn-exports").remove([result.gnn_export_path]).catch(() => {});
  }

  return NextResponse.json({ ok: true, repositoryId: result.repository_id ?? null });
}
