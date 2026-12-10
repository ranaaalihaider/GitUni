import type { DiagramDefinitionV1, DiagramEdge, DiagramNode } from "@gituni/contracts";

function edgeSignalRank(e: DiagramEdge): number {
  if (e.kind === "api_call" || e.kind === "server_action_call") return 0;
  if (e.attrs.is_violation) return 1;
  if (e.kind === "renders" || e.kind === "calls") return 2;
  if (e.kind === "db_access") return 3;
  return 4;
}

export function selectTopNodesAndEdges(
  def: DiagramDefinitionV1,
  maxNodes: number,
  maxEdges: number
): { readonly nodes: readonly DiagramNode[]; readonly edges: readonly DiagramEdge[]; readonly truncated: boolean } {
  const strongPairs = new Set(
    def.edges
      .filter((e) => e.kind === "calls" || e.kind === "renders" || e.kind === "api_call" || e.kind === "server_action_call")
      .map((e) => `${e.source}|${e.target}`)
  );
  const cleanEdges = def.edges.filter(
    (e) => !(e.kind === "imports_runtime" && !e.attrs.is_violation && strongPairs.has(`${e.source}|${e.target}`))
  );
  if (def.nodes.length <= maxNodes && cleanEdges.length <= maxEdges) {
    return { nodes: def.nodes, edges: cleanEdges, truncated: false };
  }
  const score = new Map<string, number>();
  for (const e of cleanEdges) {
    const bonus = e.kind === "api_call" || e.kind === "server_action_call" ? 60 : e.attrs.is_violation || e.kind === "renders" ? 18 : 0;
    score.set(e.source, (score.get(e.source) ?? 0) + e.weight + bonus);
    score.set(e.target, (score.get(e.target) ?? 0) + e.weight + bonus);
  }
  const rankedNodes = [...def.nodes]
    .sort((a, b) => (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0) || a.id.localeCompare(b.id))
    .slice(0, maxNodes);
  const kept = new Set(rankedNodes.map((n) => n.id));
  const keptEdges = cleanEdges
    .filter((e) => kept.has(e.source) && kept.has(e.target))
    .sort((a, b) => edgeSignalRank(a) - edgeSignalRank(b) || b.weight - a.weight)
    .slice(0, maxEdges);
  return { nodes: rankedNodes, edges: keptEdges, truncated: rankedNodes.length < def.nodes.length || keptEdges.length < cleanEdges.length };
}
