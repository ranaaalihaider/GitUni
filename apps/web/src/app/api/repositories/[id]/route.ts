import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { authenticate, deleteRepositoryData, setRepositoryArchived } from "@/lib/repositories/api-service";

const uuidSchema = z.string().uuid();
const patchSchema = z.object({ archived: z.boolean() });

export async function PATCH(
  request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const session = await authenticate();
  if (!session) {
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

  const updated = await setRepositoryArchived(session, id, parsed.data.archived);
  if (!updated) {
    return NextResponse.json({ code: "NOT_FOUND", message: "Repository not found." }, { status: 404 });
  }
  return NextResponse.json({ repository: updated });
}

export async function DELETE(
  _request: NextRequest,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const session = await authenticate();
  if (!session) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });
  }
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ code: "INVALID_ID", message: "Invalid repository ID." }, { status: 400 });
  }
  const deleted = await deleteRepositoryData(session, id);
  if (!deleted) {
    return NextResponse.json({ code: "NOT_FOUND", message: "Repository not found or already deleted." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
