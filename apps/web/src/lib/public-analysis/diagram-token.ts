import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import type { DiagramSnapshotData } from "@/lib/diagrams/types";

// Only the server can issue graph data for a guest snapshot. Never trust a
// client-supplied graph directly, especially for the AI architecture route.
function signature(payload: string) {
  const key = process.env.GITHUB_TOKEN_ENC_KEY || process.env.SUPABASE_SECRET_KEY;
  return key ? createHmac("sha256", key).update("gituni:guest-diagram:v1:").update(payload).digest() : null;
}

export function signGuestDiagram(data: DiagramSnapshotData, expiresAt: number) {
  const payload = gzipSync(JSON.stringify({ data, expiresAt }), { level: 1 }).toString("base64url");
  const mac = signature(payload);
  return mac ? mac.toString("base64url") + "." + payload : undefined;
}

export function readGuestDiagram(id: string, token: unknown): DiagramSnapshotData | null {
  if (!id.startsWith("pub_") || typeof token !== "string" || token[43] !== ".") return null;
  const payload = token.slice(44);
  const expected = signature(payload);
  const actual = Buffer.from(token.slice(0, 43), "base64url");
  if (!expected || actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const { data, expiresAt } = JSON.parse(gunzipSync(Buffer.from(payload, "base64url")).toString());
    return expiresAt > Date.now() && data.analysisSnapshotId === id ? data : null;
  } catch {
    return null;
  }
}
