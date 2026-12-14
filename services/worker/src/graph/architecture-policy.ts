import { z } from "zod";
import type { GraphEdgeRecord } from "@gituni/contracts";

// Repository policy is data only. Never import the project's configuration code.
const paths = z.array(z.string().min(1).max(300).regex(/^(?!\/)(?!.*(?:^|\/)\.\.?(?:\/|$))[^\\*]+$/)).max(100);
const schema = z.object({
  compositionRoots: paths.default([]),
  featurePublicPaths: paths.default([]),
  entryPoints: paths.default([]),
  featureBoundaries: z.enum(["infer", "strict"]).default("infer"),
  serverComponentData: z.enum(["allow", "review", "forbid"]).default("allow"),
}).strict();

export type ArchitecturePolicy = z.infer<typeof schema>;

export function readArchitecturePolicy(input: unknown) {
  const parsed = schema.safeParse(input === undefined ? {} : input);
  return { rules: parsed.success ? parsed.data : schema.parse({}), invalid: !parsed.success };
}

export function matchesPath(file: string, paths: readonly string[]) {
  return paths.some(p => p.endsWith("/") ? file.startsWith(p) : file === p);
}

// Infer composition only for actual render relationships from the same module.
// A helper importing private state from another feature still merits review.
export function compositionPairs(edges: readonly GraphEdgeRecord[], policy: ArchitecturePolicy) {
  const targets = new Map<string, Set<string>>();
  const pairs = new Set<string>();
  if (policy.featureBoundaries === "strict") return pairs;
  for (const edge of edges) {
    if (!edge.crosses_feature || edge.type !== "renders") continue;
    const feature = edge.target_id.match(/^(.*?\bfeatures\/[^/]+)\//)?.[1];
    if (!feature) continue;
    const set = targets.get(edge.source_id) ?? new Set<string>();
    set.add(feature);
    targets.set(edge.source_id, set);
  }
  for (const e of edges) {
    if (e.type === "renders" && (targets.get(e.source_id)?.size ?? 0) >= 2) {
      pairs.add(JSON.stringify([e.source_id, e.target_id]));
    }
  }
  return pairs;
}
