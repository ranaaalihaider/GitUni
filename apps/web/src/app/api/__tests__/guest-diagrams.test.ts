import type { DiagramSnapshotData } from "@/lib/diagrams/types";
import { makeRichSnapshot } from "@/lib/diagrams/__tests__/snapshot";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/diagrams/route";
import { POST as architecture } from "@/app/api/analyses/[id]/gitdiagram/route";
import { signGuestDiagram } from "@/lib/public-analysis/guest-token";

jest.mock("server-only", () => ({}));
jest.mock("@/lib/auth/session", () => ({}));
jest.mock("@/lib/diagrams/queries", () => ({}));
jest.mock("@/lib/diagrams/service", () => ({}));
jest.mock("@/lib/analysis/gitdiagram-route-service", () => ({}));
jest.mock("@/lib/diagrams/gitdiagram-engine", () => ({
  generateGitDiagramSystemArchitecture: async (data: DiagramSnapshotData) => ({ mermaidCode: data.analysisSnapshotId }),
}));

test("a cold diagram route accepts only fresh signed data for the requested guest snapshot", async () => {
  const previous = process.env.GITHUB_TOKEN_ENC_KEY;
  process.env.GITHUB_TOKEN_ENC_KEY = "guest-test-key";
  try {
    const snapshotId = "pub_cold";
    const data = makeRichSnapshot({ analysisSnapshotId: snapshotId });
    const request = (diagramToken: string | undefined, id = snapshotId) => POST(new NextRequest("https://example.org/api/diagrams", {
      method: "POST",
      body: JSON.stringify({ snapshotId: id, diagramType: "layered_architecture", diagramToken }),
    }));
    const token = signGuestDiagram(data, Date.now() + 60000);
    expect((await request(undefined)).status).toBe(404);
    const response = await request(token);
    expect(response.status).toBe(200);
    expect((await response.json()).definition.status).toBe("available");
    const system = await architecture(new NextRequest("https://example.org/api/analyses/pub_cold/gitdiagram", {
      method: "POST", body: JSON.stringify({ diagramToken: token }),
    }), { params: Promise.resolve({ id: snapshotId }) });
    expect((await system.json()).mermaidCode).toBe(snapshotId);
    expect((await request(token + "x")).status).toBe(404);
    expect((await request(token, "pub_other")).status).toBe(404);
    expect((await request(signGuestDiagram(data, Date.now() - 1))).status).toBe(404);
  } finally {
    if (previous === undefined) delete process.env.GITHUB_TOKEN_ENC_KEY;
    else process.env.GITHUB_TOKEN_ENC_KEY = previous;
  }
});
