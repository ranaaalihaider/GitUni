export interface ResolvedImportEdge {
  readonly source: string;
  readonly target: string;
  readonly isTypeOnly: boolean;
  readonly isDynamic: boolean;
  readonly line: number;
}

export interface FileCouplingMetrics {
  readonly fanIn: number;
  readonly fanOut: number;
  readonly instability: number;
  readonly cbo: number;
  readonly depthFromEntry: number | null;
}

export interface ImportGraphSummary {
  readonly perFile: ReadonlyMap<string, FileCouplingMetrics>;
  readonly cycles: ReadonlyArray<readonly string[]>;
  readonly longestChain: number;
  readonly folderCohesionAvg: number | null;
}

export function findStronglyConnectedCycles(
  nodes: readonly string[],
  runtimeAdj: ReadonlyMap<string, ReadonlySet<string>>
): readonly (readonly string[])[] {
  let index = 0;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const cycles: string[][] = [];

  function strongConnect(v: string): void {
    indices.set(v, index);
    lowlink.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);

    for (const w of runtimeAdj.get(v) ?? []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }
    if (lowlink.get(v) === indices.get(v)) {
      const comp: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        comp.push(w);
      } while (w !== v);
      if (comp.length > 1 || (comp.length === 1 && runtimeAdj.get(v)?.has(v))) cycles.push(comp.sort());
    }
  }

  for (const n of [...nodes].sort()) if (!indices.has(n)) strongConnect(n);
  return cycles.sort((a, b) => b.length - a.length || (a[0] ?? "").localeCompare(b[0] ?? ""));
}

function computeDepthsFromEntries(entries: readonly string[], adj: ReadonlyMap<string, ReadonlySet<string>>): Map<string, number> {
  const depth = new Map<string, number>();
  const queue: string[] = [];
  for (const e of [...entries].sort()) { depth.set(e, 0); queue.push(e); }
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++]!;
    const d = depth.get(cur)!;
    for (const next of adj.get(cur) ?? []) {
      if (!depth.has(next)) { depth.set(next, d + 1); queue.push(next); }
    }
  }
  return depth;
}

function computeLongestDagChain(nodes: readonly string[], adj: ReadonlyMap<string, ReadonlySet<string>>): number {
  const memo = new Map<string, number>();
  const visiting = new Set<string>();
  function dfs(u: string): number {
    if (memo.has(u)) return memo.get(u)!;
    if (visiting.has(u)) return 0;
    visiting.add(u);
    let best = 0;
    for (const v of adj.get(u) ?? []) if (!visiting.has(v)) best = Math.max(best, 1 + dfs(v));
    visiting.delete(u);
    memo.set(u, best);
    return best;
  }
  return nodes.reduce((best, n) => Math.max(best, dfs(n)), 0);
}

function computeFolderCohesionAvg(
  nodes: readonly string[],
  folderByFile: ReadonlyMap<string, string>,
  outAll: ReadonlyMap<string, ReadonlySet<string>>
): number | null {
  const byFolder = new Map<string, string[]>();
  for (const n of nodes) {
    const f = folderByFile.get(n) ?? "";
    const list = byFolder.get(f) ?? [];
    list.push(n);
    byFolder.set(f, list);
  }
  const scores: number[] = [];
  for (const [folder, members] of byFolder.entries()) {
    if (members.length < 2) continue;
    let internal = 0;
    let outgoing = 0;
    for (const m of members) {
      for (const t of outAll.get(m) ?? []) {
        if ((folderByFile.get(t) ?? "") === folder) internal += 1;
        else outgoing += 1;
      }
    }
    if (internal + outgoing > 0) scores.push(internal / (internal + outgoing));
  }
  return scores.length > 0 ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(4)) : null;
}

export function computeImportGraphMetrics(params: {
  readonly nodes: readonly string[];
  readonly entryPoints: readonly string[];
  readonly folderByFile: ReadonlyMap<string, string>;
  readonly edges: readonly ResolvedImportEdge[];
}): ImportGraphSummary {
  const outAll = new Map<string, Set<string>>();
  const inAll = new Map<string, Set<string>>();
  const runtimeAdj = new Map<string, Set<string>>();
  for (const n of params.nodes) { outAll.set(n, new Set()); inAll.set(n, new Set()); runtimeAdj.set(n, new Set()); }
  for (const e of params.edges) {
    if (!outAll.has(e.source) || !inAll.has(e.target)) continue;
    outAll.get(e.source)!.add(e.target);
    inAll.get(e.target)!.add(e.source);
    if (!e.isTypeOnly && !e.isDynamic) runtimeAdj.get(e.source)!.add(e.target);
  }
  const depths = computeDepthsFromEntries(params.entryPoints, runtimeAdj);
  const perFile = new Map<string, FileCouplingMetrics>();
  for (const n of params.nodes) {
    const fin = inAll.get(n)!.size;
    const fout = outAll.get(n)!.size;
    perFile.set(n, {
      fanIn: fin,
      fanOut: fout,
      instability: fin + fout > 0 ? Number((fout / (fin + fout)).toFixed(4)) : 0,
      cbo: new Set([...inAll.get(n)!, ...outAll.get(n)!]).size,
      depthFromEntry: depths.get(n) ?? null,
    });
  }
  // Contract each strongly connected component before measuring DAG depth.
  const cycles = findStronglyConnectedCycles(params.nodes, runtimeAdj);
  const representative = new Map<string, string>();
  for (const cycle of cycles) for (const node of cycle) representative.set(node, cycle[0]!);
  const dag = new Map<string, Set<string>>();
  for (const [node, neighbors] of runtimeAdj) {
    const from = representative.get(node) ?? node;
    const targets = dag.get(from) ?? new Set<string>();
    for (const neighbor of neighbors) {
      const to = representative.get(neighbor) ?? neighbor;
      if (from !== to) targets.add(to);
    }
    dag.set(from, targets);
  }
  return {
    perFile, cycles,
    longestChain: computeLongestDagChain([...dag.keys()], dag),
    folderCohesionAvg: computeFolderCohesionAvg(params.nodes, params.folderByFile, outAll),
  };
}
