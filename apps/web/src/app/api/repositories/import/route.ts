import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDecryptedGitHubToken } from "@/lib/github/connection-store";
import { GitHubApiError } from "@/lib/github/client";
import { validateGitHubRepository } from "@/lib/github/validator";
import { parseGitHubRepoUrl } from "@/lib/validation/repository";
import { authenticate, saveImportedRepository } from "@/lib/repositories/api-service";
import { zodToSafeError } from "@/lib/errors/safe-errors";

const importBodySchema = z.object({
  url: z.string().trim().min(1, "Enter a GitHub repository URL."),
  branch: z.string().trim().max(120).optional(),
  startAnalysis: z.boolean().optional().default(true),
});

export async function POST(request: NextRequest) {
  const session = await authenticate();
  if (!session) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Authentication required." }, { status: 401 });
  }
  const active = await getDecryptedGitHubToken(session.userId);
  if (!active) {
    return NextResponse.json(
      { code: "GITHUB_NOT_CONNECTED", message: "Connect your GitHub account before importing repositories." },
      { status: 400 },
    );
  }

  const parsedBody = importBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsedBody.success) {
    return NextResponse.json(zodToSafeError(parsedBody.error), { status: 400 });
  }
  const parsedUrl = parseGitHubRepoUrl(parsedBody.data.url);
  if (!parsedUrl.ok) {
    return NextResponse.json(parsedUrl.error, { status: 400 });
  }

  try {
    const validated = await validateGitHubRepository({
      userId: session.userId,
      token: active.token,
      privateAccessGranted: active.privateAccessGranted,
      owner: parsedUrl.value.owner,
      name: parsedUrl.value.name,
      branchHint: parsedBody.data.branch ?? parsedUrl.value.branchHint,
    });
    const res = await saveImportedRepository(session.userId, validated, parsedBody.data.startAnalysis);
    return NextResponse.json(res.body, { status: res.status });
  } catch (err) {
    if (err instanceof GitHubApiError) {
      return NextResponse.json({ code: err.code, message: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { code: "VALIDATION_FAILED", message: "Could not validate repository at this time." },
      { status: 502 },
    );
  }
}
