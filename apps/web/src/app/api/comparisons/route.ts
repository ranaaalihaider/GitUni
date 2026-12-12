import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { zodToSafeError } from "@/lib/errors/safe-errors";
import { authenticateComparisonUser, createComparison, listComparisons } from "@/lib/comparisons/service";

const comparisonSchema = z
  .object({
    repositoryId: z.string().uuid(),
    branch: z.string().trim().min(1).max(120),
    baseCommitSha: z.string().regex(/^[0-9a-f]{40}$/, "Base commit must be a 40-char SHA."),
    headCommitSha: z.string().regex(/^[0-9a-f]{40}$/, "Head commit must be a 40-char SHA."),
  })
  .refine((v) => v.baseCommitSha !== v.headCommitSha, {
    path: ["headCommitSha"],
    message: "Select two different commits to compare.",
  });

function failureResponse(r: { status: number; code: string; message: string }) {
  return NextResponse.json({ code: r.code, message: r.message }, { status: r.status });
}

export async function GET() {
  const auth = await authenticateComparisonUser();
  if (!auth.ok) return failureResponse(auth);
  const result = await listComparisons(auth.ctx);
  if (!result.ok) return failureResponse(result);
  return NextResponse.json({ comparisons: result.comparisons });
}

export async function POST(request: NextRequest) {
  const auth = await authenticateComparisonUser();
  if (!auth.ok) return failureResponse(auth);
  const parsed = comparisonSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json(zodToSafeError(parsed.error), { status: 400 });

  const result = await createComparison(auth.ctx, parsed.data);
  if (!result.ok) return failureResponse(result);
  return NextResponse.json({ comparison: result.comparison, baseJob: result.baseJob, headJob: result.headJob }, { status: 201 });
}
