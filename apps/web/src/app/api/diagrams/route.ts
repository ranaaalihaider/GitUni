import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { DiagramOptions, DiagramType } from "@gituni/contracts";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { loadDiagramSnapshotData } from "@/features/diagrams/queries";
import { findCachedDiagramBySnapshotId, getOrCreateCachedDiagram } from "@/features/diagrams/service";
import { ALL_DIAGRAM_TYPES } from "@/lib/diagrams/types";
import { DiagramVerificationError } from "@/lib/diagrams/verify";

const requestSchema = z.object({
  snapshotId: z.string().uuid(),
  compareSnapshotId: z.string().uuid().nullable().optional(),
  diagramType: z.enum(ALL_DIAGRAM_TYPES as [DiagramType, ...DiagramType[]]),
  options: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ code: "UNAUTHORIZED", message: "Sign in required." }, { status: 401 });

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ code: "INVALID_REQUEST", message: "Invalid diagram parameters." }, { status: 400 });

  const { snapshotId, compareSnapshotId, diagramType, options } = parsed.data;
  const cached = await findCachedDiagramBySnapshotId({
    snapshotId,
    compareSnapshotId: compareSnapshotId ?? null,
    diagramType,
    options: options as DiagramOptions | undefined,
  });
  if (cached) return NextResponse.json(cached);

  const [headData, baseData] = await Promise.all([
    loadDiagramSnapshotData(snapshotId),
    compareSnapshotId ? loadDiagramSnapshotData(compareSnapshotId) : Promise.resolve(null),
  ]);
  if (!headData || (compareSnapshotId && !baseData)) {
    return NextResponse.json({ code: "NOT_FOUND", message: "Analysis graph snapshot not found." }, { status: 404 });
  }

  try {
    const result = await getOrCreateCachedDiagram({
      userId: user.id,
      diagramType,
      headData,
      baseData,
      options: options as DiagramOptions | undefined,
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof DiagramVerificationError ? err.message : "Diagram generation failed safely.";
    return NextResponse.json({ code: "RENDER_ERROR", status: "failed", message }, { status: 500 });
  }
}
