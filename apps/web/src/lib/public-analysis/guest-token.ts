import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import type { DiagramSnapshotData } from "@/lib/diagrams/types";
import type { QualityScorecard } from "@gituni/contracts";

interface GuestScore {
  readonly analysisSnapshotId: string;
  readonly repositoryName: string;
  readonly commitSha: string;
  readonly branch: string;
  readonly scorecard: QualityScorecard;
}

type Payloads = { diagram: DiagramSnapshotData; score: GuestScore };

// Separate signing domains prevent reuse of a graph as a scorecard or vice versa.
function signature(kind: keyof Payloads, payload: string) {
  const key = process.env.GITHUB_TOKEN_ENC_KEY || process.env.SUPABASE_SECRET_KEY;
  return key ? createHmac("sha256", key).update(`gituni:guest-${kind}:v1:`).update(payload).digest() : null;
}

function sign<K extends keyof Payloads>(kind: K, data: Payloads[K], expiresAt: number) {
  const payload = gzipSync(JSON.stringify({ data, expiresAt }), { level: 1 }).toString("base64url");
  const mac = signature(kind, payload);
  return mac ? mac.toString("base64url") + "." + payload : undefined;
}

function read<K extends keyof Payloads>(kind: K, id: string, token: unknown): Payloads[K] | null {
  if (!id.startsWith("pub_") || typeof token !== "string" || token[43] !== ".") return null;
  const payload = token.slice(44);
  const expected = signature(kind, payload);
  const actual = Buffer.from(token.slice(0, 43), "base64url");
  if (!expected || actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const { data, expiresAt } = JSON.parse(gunzipSync(Buffer.from(payload, "base64url")).toString());
    return expiresAt > Date.now() && data.analysisSnapshotId === id ? data : null;
  } catch {
    return null;
  }
}

export const signGuestDiagram = (data: DiagramSnapshotData, expiresAt: number) => sign("diagram", data, expiresAt);
export const readGuestDiagram = (id: string, token: unknown) => read("diagram", id, token);
export const signGuestScore = (data: GuestScore, expiresAt: number) => sign("score", data, expiresAt);
export const readGuestScore = (id: string, token: unknown) => read("score", id, token);
