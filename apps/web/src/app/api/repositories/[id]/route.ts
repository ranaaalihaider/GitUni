import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getVerifiedUser } from "@/lib/supabase/server";

const uuidSchema = z.string().uuid();
const patchSchema = z.object({ archived: z.boolean() });

export async function PATCH(
  request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> }
) {
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });
  }
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ code: "INVALID_ID", message: "Invalid repository ID." }, { status: 400 });
  }
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ code: "INVALID_BODY", message: "Expected { archived: boolean }." }, { status: 400 });
  }

  const archivedAt = parsed.data.archived ? new Date().toISOString() : null;
  const { data, error } = await supabase
    .from("repositories")
    .update({ archived_at: archivedAt })
    .eq("id", id)
    .select("id, archived_at")
    .maybeSingle();

  if (error || !data) {
    return NextResponse.json({ code: "NOT_FOUND", message: "Repository not found." }, { status: 404 });
  }
  return NextResponse.json({ repository: data });
}

export async function DELETE(
  _request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> }
) {
  const { supabase, user } = await getVerifiedUser();
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });
  }
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ code: "INVALID_ID", message: "Invalid repository ID." }, { status: 400 });
  }
  const { data: deleted, error } = await supabase.rpc("delete_repository_data", { p_repo_id: id });
  if (error || !deleted) {
    return NextResponse.json({ code: "NOT_FOUND", message: "Repository not found or already deleted." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
