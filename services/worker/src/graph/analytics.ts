import type { GraphCycleRecord, GraphEdgeRecord } from "@gituni/contracts";
import { findStronglyConnectedCycles } from "../metrics/graph-metrics.ts";

function pageRankIteration(
  nodes: readonly string[],
  pr: ReadonlyMap<string, number>,
  outWeighted: ReadonlyMap<string, ReadonlyArray<{ readonly target: string; readonly weight: number }>>,
  outSum: ReadonlyMap<string, number>
): { readonly next: Map<string, number>; readonly diff: number } {
  const n = nodes.length;
  const d = 0.85;
  const next = new Map<string, number>();
  let dangling = 0;
  for (const id of nodes) {
    next.set(id, (1 - d) / n);
    if ((outSum.get(id) ?? 0) === 0) dangling += pr.get(id) ?? 0;
  }
  const share = (d * dangling) / n;
  for (const id of nodes) {
    const score = pr.get(id) ?? 0;
    next.set(id, (next.get(id) ?? 0) + share);
    const total = outSum.get(id) ?? 0;
    if (total === 0) continue;
    for (const link of outWeighted.get(id) ?? []) {
      next.set(link.target, (next.get(link.target) ?? 0) + d * score * (link.weight / total));
    }
  }
  const diff = nodes.reduce((acc, id) => acc + Math.abs((next.get(id) ?? 0) - (pr.get(id) ?? 0)), 0);
  return { next, diff };
}

export function computePageRank(nodes: readonly string[], edges: readonly GraphEdgeRecord[]): ReadonlyMap<string, number> {
  const n = nodes.length;
  const pr = new Map<string, number>(nodes.map((id) => [id, n > 0 ? 1 / n : 0]));
  if (n === 0) return pr;
  const outWeighted = new Map<string, Array<{ readonly target: string; readonly weight: number }>>(nodes.map((id) => [id, []]));
  const outSum = new Map<string, number>(nodes.map((id) => [id, 0]));
  for (const e of edges) {
    if (!outWeighted.has(e.source_id) || !outWeighted.has(e.target_id) || e.is_type_only) continue;
    outWeighted.get(e.source_id)!.push({ target: e.target_id, weight: e.weight });
    outSum.set(e.source_id, (outSum.get(e.source_id) ?? 0) + e.weight);
  }
  for (let iter = 0; iter < 100; iter += 1) {
    const { next, diff } = pageRankIteration(nodes, pr, outWeighted, outSum);
    for (const id of nodes) pr.set(id, next.get(id) ?? 0);
    if (diff < 1e-8) break;
  }
  for (const id of nodes) pr.set(id, Number((pr.get(id) ?? 0).toFixed(6)));
  return pr;
}

function accumulateBrandesFromSource(s: string, nodes: readonly string[], adj: ReadonlyMap<string, readonly string[]>, cb: Map<string, number>): void {
  const stack: string[] = [];
  const pred = new Map<string, string[]>(nodes.map((v) => [v, []]));
  const sigma = new Map<string, number>(nodes.map((v) => [v, 0]));
  const dist = new Map<string, number>(nodes.map((v) => [v, -1]));
  sigma.set(s, 1);
  dist.set(s, 0);
  const queue = [s];
  for (let head = 0; head < queue.length; head += 1) {
    const v = queue[head]!;
    stack.push(v);
    for (const w of adj.get(v) ?? []) {
      if (dist.get(w)! < 0) { queue.push(w); dist.set(w, dist.get(v)! + 1); }
      if (dist.get(w) === dist.get(v)! + 1) { sigma.set(w, sigma.get(w)! + sigma.get(v)!); pred.get(w)!.push(v); }
    }
  }
  const delta = new Map<string, number>(nodes.map((v) => [v, 0]));
  while (stack.length > 0) {
    const w = stack.pop()!;
    for (const v of pred.get(w) ?? []) {
      delta.set(v, delta.get(v)! + (sigma.get(v)! / Math.max(1, sigma.get(w)!)) * (1 + delta.get(w)!));
    }
    if (w !== s) cb.set(w, cb.get(w)! + delta.get(w)!);
  }
}

export function computeBrandesBetweenness(nodes: readonly string[], edges: readonly GraphEdgeRecord[]): ReadonlyMap<string, number> {
  const cb = new Map<string, number>(nodes.map((id) => [id, 0]));
  const adj = new Map<string, string[]>(nodes.map((id) => [id, []]));
  for (const e of edges) {
    if (!adj.has(e.source_id) || !adj.has(e.target_id) || e.is_type_only) continue;
    const list = adj.get(e.source_id)!;
    if (!list.includes(e.target_id)) list.push(e.target_id);
  }
  for (const s of nodes) accumulateBrandesFromSource(s, nodes, adj, cb);
  const scale = nodes.length > 2 ? 1 / ((nodes.length - 1) * (nodes.length - 2)) : 0;
  for (const id of nodes) cb.set(id, Number(((cb.get(id) ?? 0) * scale).toFixed(6)));
  return cb;
}

function calcModularityQ(partition: ReadonlyMap<string, number | string>, undirAdj: ReadonlyMap<string, ReadonlyMap<string, number>>, twoM: number): number {
  if (twoM <= 0) return 0;
  const commDeg = new Map<number | string, number>();
  const commInt = new Map<number | string, number>();
  for (const [u, neighbors] of undirAdj.entries()) {
    const cu = partition.get(u);
    if (cu === undefined) continue;
    let deg = 0;
    for (const [v, w] of neighbors.entries()) {
      deg += w;
      if (partition.get(v) === cu) commInt.set(cu, (commInt.get(cu) ?? 0) + w);
    }
    commDeg.set(cu, (commDeg.get(cu) ?? 0) + deg);
  }
  let q = 0;
  for (const [c, deg] of commDeg.entries()) q += (commInt.get(c) ?? 0) / twoM - (deg / twoM) ** 2;
  return Number(q.toFixed(6));
}

function runLouvainPass(
  sorted: readonly string[],
  undir: ReadonlyMap<string, ReadonlyMap<string, number>>,
  state: { readonly comm: Map<string, number>; readonly nodeDeg: ReadonlyMap<string, number>; readonly commTot: Map<number, number>; readonly twoM: number }
): boolean {
  let moved = false;
  for (const u of sorted) {
    const curC = state.comm.get(u)!;
    const ki = state.nodeDeg.get(u) ?? 0;
    const weights = new Map<number, number>();
    for (const [v, w] of undir.get(u)?.entries() ?? []) {
      const cv = state.comm.get(v)!;
      weights.set(cv, (weights.get(cv) ?? 0) + w);
    }
    state.commTot.set(curC, (state.commTot.get(curC) ?? 0) - ki);
    let bestC = curC;
    let bestGain = 0;
    for (const [candC, kIn] of [...weights.entries()].sort((a, b) => a[0] - b[0])) {
      const gain = kIn - ((state.commTot.get(candC) ?? 0) * ki) / state.twoM;
      if (gain > bestGain + 1e-9) { bestGain = gain; bestC = candC; }
    }
    state.comm.set(u, bestC);
    state.commTot.set(bestC, (state.commTot.get(bestC) ?? 0) + ki);
    if (bestC !== curC) moved = true;
  }
  return moved;
}

export function computeLouvainAndFolderModularity(
  nodes: readonly string[],
  edges: readonly GraphEdgeRecord[],
  folderByFile: ReadonlyMap<string, string>
): { readonly communityByNode: ReadonlyMap<string, number>; readonly qCommunity: number; readonly qFolder: number; readonly modularityGap: number } {
  const sorted = [...nodes].sort();
  const undir = new Map<string, Map<string, number>>(sorted.map((n) => [n, new Map()]));
  let twoM = 0;
  for (const e of edges) {
    if (!undir.has(e.source_id) || !undir.has(e.target_id) || e.source_id === e.target_id) continue;
    undir.get(e.source_id)!.set(e.target_id, (undir.get(e.source_id)!.get(e.target_id) ?? 0) + e.weight);
    undir.get(e.target_id)!.set(e.source_id, (undir.get(e.target_id)!.get(e.source_id) ?? 0) + e.weight);
    twoM += 2 * e.weight;
  }
  const comm = new Map<string, number>(sorted.map((n, i) => [n, i]));
  const nodeDeg = new Map<string, number>(sorted.map((n) => [n, [...(undir.get(n)?.values() ?? [])].reduce((a, b) => a + b, 0)]));
  const commTot = new Map<number, number>(sorted.map((n, i) => [i, nodeDeg.get(n) ?? 0]));
  if (twoM > 0) for (let pass = 0; pass < 10 && runLouvainPass(sorted, undir, { comm, nodeDeg, commTot, twoM }); pass += 1) { /* iterate */ }

  const renumber = new Map<number, number>();
  const compact = new Map<string, number>();
  for (const n of sorted) {
    const raw = comm.get(n)!;
    if (!renumber.has(raw)) renumber.set(raw, renumber.size);
    compact.set(n, renumber.get(raw)!);
  }
  const folderPartition = new Map<string, string>(sorted.map((n) => [n, (folderByFile.get(n) ?? "").split("/").slice(0, 2).join("/")]));
  const qCommunity = calcModularityQ(compact, undir, twoM);
  const qFolder = calcModularityQ(folderPartition, undir, twoM);
  return { communityByNode: compact, qCommunity, qFolder, modularityGap: Number((qCommunity - qFolder).toFixed(6)) };
}

export function analyzeFactualCycles(nodes: readonly string[], edges: readonly GraphEdgeRecord[], barrelPaths: ReadonlySet<string>, includeDynamic: boolean): readonly GraphCycleRecord[] {
  const adj = new Map<string, Set<string>>(nodes.map((n) => [n, new Set()]));
  const edgeIdByPair = new Map<string, string>();
  for (const e of edges) {
    const isRuntimeKind = e.type === "imports_runtime" || e.type === "reexports" || (includeDynamic && e.type === "imports_dynamic");
    if (!isRuntimeKind || e.is_type_only || e.via_barrel || !adj.has(e.source_id) || !adj.has(e.target_id)) continue;
    adj.get(e.source_id)!.add(e.target_id);
    edgeIdByPair.set(`${e.source_id}->${e.target_id}`, e.id);
  }
  return findStronglyConnectedCycles(nodes, adj).map((members, idx) => {
    const mSet = new Set(members);
    const edgeIds: string[] = [];
    for (const u of members) for (const v of adj.get(u) ?? []) if (mSet.has(v)) { const eid = edgeIdByPair.get(`${u}->${v}`); if (eid) edgeIds.push(eid); }
    return { cycle_id: idx + 1, size: members.length, node_ids: members, path: [...members, members[0]!], edge_ids: edgeIds.sort(), through_barrel: members.some((m) => barrelPaths.has(m)), includes_dynamic: includeDynamic };
  });
}

export function countWeakComponents(nodes: readonly string[], edges: readonly GraphEdgeRecord[]): number {
  const undir = new Map<string, Set<string>>(nodes.map((n) => [n, new Set()]));
  for (const e of edges) {
    if (!undir.has(e.source_id) || !undir.has(e.target_id)) continue;
    undir.get(e.source_id)!.add(e.target_id);
    undir.get(e.target_id)!.add(e.source_id);
  }
  const visited = new Set<string>();
  let comps = 0;
  for (const n of nodes) {
    if (visited.has(n)) continue;
    comps += 1;
    const stack = [n];
    visited.add(n);
    while (stack.length > 0) {
      const cur = stack.pop()!;
      for (const nxt of undir.get(cur) ?? []) if (!visited.has(nxt)) { visited.add(nxt); stack.push(nxt); }
    }
  }
  return comps;
}
