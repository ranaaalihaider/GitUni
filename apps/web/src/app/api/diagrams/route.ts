import crypto from "node:crypto";
import { readGuestDiagram } from "@/lib/public-analysis/diagram-token";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { DiagramOptions, DiagramType } from "@gituni/contracts";
import { getCurrentAuthUserId } from "@/lib/auth/session";
import { loadDiagramSnapshotData } from "@/lib/diagrams/queries";
import { findCachedDiagramBySnapshotId, getOrCreateCachedDiagram } from "@/lib/diagrams/service";
import { generateDiagramDefinition } from "@/lib/diagrams/generate";
import { ALL_DIAGRAM_TYPES, hashDiagramOptions, normalizeDiagramOptions } from "@/lib/diagrams/types";
import { DiagramVerificationError } from "@/lib/diagrams/verify";
import { getPublicAnalysis, isPublicSnapshotId, putPublicDiagram } from "@/lib/public-analysis/store";

const requestSchema = z.object({
  snapshotId: z.string().min(4),
  diagramToken: z.string().optional(),
  compareSnapshotId: z.string().uuid().nullable().optional(),
  diagramType: z.enum(ALL_DIAGRAM_TYPES as [DiagramType, ...DiagramType[]]),
  options: z.record(z.string(), z.unknown()).optional(),
});

function handlePublicDiagramPost(snapshotId: string, diagramType: DiagramType, options?: DiagramOptions, diagramToken?: string) {
  const pub = getPublicAnalysis(snapshotId);
  const headData = pub?.diagramData ?? readGuestDiagram(snapshotId, diagramToken);
  if (!headData) return NextResponse.json({ code: "NOT_FOUND", message: "Temporary public analysis expired. Re-run analysis." }, { status: 404 });
  const optionsHash = hashDiagramOptions(normalizeDiagramOptions(options));
  const key = `${diagramType}::${optionsHash}`;
  const hit = pub?.diagramsByKey.get(key);
  if (hit) return NextResponse.json({ id: hit.id, cached: true, definition: hit.definition });
  try {
    const generated = generateDiagramDefinition({ diagramType, headData, options });
    const id = `pubdiag_${crypto.createHash("sha256").update(`${snapshotId}:${key}`).digest("hex").slice(0, 16)}`;
    pub?.diagramsByKey.set(key, { id, definition: generated.definition });
    putPublicDiagram(id, diagramType, generated.definition);
    return NextResponse.json({ id, cached: false, definition: generated.definition });
  } catch (err) {
    const message = err instanceof DiagramVerificationError ? err.message : "Diagram generation failed safely.";
    return NextResponse.json({ code: "RENDER_ERROR", status: "failed", message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ code: "INVALID_REQUEST", message: "Invalid diagram parameters." }, { status: 400 });

  const { snapshotId, compareSnapshotId, diagramType, options } = parsed.data;
  if (isPublicSnapshotId(snapshotId)) {
    return handlePublicDiagramPost(snapshotId, diagramType, options as DiagramOptions | undefined, parsed.data.diagramToken);
  }

  const userId = await getCurrentAuthUserId();
  if (!userId) return NextResponse.json({ code: "UNAUTHORIZED", message: "Sign in required." }, { status: 401 });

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
      userId,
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
