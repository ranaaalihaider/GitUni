import type { DiagramEdge } from "@gituni/contracts";

export interface CompiledMermaidDiagram {
  readonly code: string;
  readonly idToDiagramNode: Readonly<Record<string, string>>;
  readonly orderedEdges: readonly DiagramEdge[];
  readonly truncated: boolean;
  readonly renderedNodes: number;
  readonly renderedEdges: number;
}

export function cleanText(raw: string, maxLen = 44): string {
  const cleaned = raw.replace(/[\r\n\t]+/g, " ").replace(/["'`<>[\]{}()|;]/g, "").replace(/\s+/g, " ").trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned || "node";
}

export function cleanIdentifier(raw: string, fallback: string): string {
  const stripped = raw.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^_+/, "");
  if (!stripped) return fallback;
  return /^[0-9]/.test(stripped) ? `T_${stripped}` : stripped;
}

