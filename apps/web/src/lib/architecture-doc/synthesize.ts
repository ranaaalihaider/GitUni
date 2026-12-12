import type { CodeSymbolRecord, FindingRecord, GraphNodeRecord, RepoMetricsSummary } from "@gituni/contracts";
import type { DiagramSnapshotData } from "@/lib/diagrams/types";

export interface WikiSubsystem {
  readonly id: string;
  readonly name: string;
  readonly primaryLayer: string;
  readonly fileCount: number;
  readonly totalLoc: number;
  readonly violationCount: number;
  readonly instabilityAvg: number;
  readonly dependsOn: readonly string[];
  readonly dependedBy: readonly string[];
  readonly keyFiles: ReadonlyArray<{ readonly path: string; readonly role: string; readonly loc: number; readonly isHub: boolean; readonly isGod: boolean }>;
  readonly keySymbols: readonly string[];
}

export interface WikiEntryPoint {
  readonly path: string;
  readonly role: string;
  readonly zone: string;
  readonly layer: string;
  readonly loc: number;
  readonly outgoingCount: number;
}

export interface WikiLayerRuleSummary {
  readonly layer: string;
  readonly fileCount: number;
  readonly sharePct: number;
  readonly allowedTargets: readonly string[];
}

export interface ArchitectureWikiModel {
  readonly repositoryName: string;
  readonly branch: string;
  readonly commitSha: string;
  readonly graphHash: string;
  readonly summaryText: string;
  readonly routerProfile: string;
  readonly metrics: RepoMetricsSummary;
  readonly layers: readonly WikiLayerRuleSummary[];
  readonly entryPoints: readonly WikiEntryPoint[];
  readonly subsystems: readonly WikiSubsystem[];
  readonly hubs: readonly GraphNodeRecord[];
  readonly godModules: readonly GraphNodeRecord[];
  readonly topViolations: readonly FindingRecord[];
  readonly cyclesCount: number;
  readonly cyclePaths: ReadonlyArray<readonly string[]>;
  readonly schemaEntityCount: number;
  readonly schemaEntities: ReadonlyArray<{ readonly name: string; readonly orm: string; readonly fieldCount: number; readonly sourcePath: string }>;
  readonly topClassesAndInterfaces: ReadonlyArray<{ readonly name: string; readonly kind: string; readonly path: string; readonly extendsName: string | null }>;
}

const LAYER_RULES: Readonly<Record<string, readonly string[]>> = {
  presentation: ["state", "shared", "api (via HTTP/actions)"],
  state: ["logic", "shared"],
  api: ["logic", "data", "shared"],
  logic: ["data", "shared"],
  data: ["shared"],
  shared: ["shared"],
  unknown: ["shared"],
};

function moduleBucket(folder: string): string {
  const parts = folder.split("/").filter(Boolean);
  if (parts.length === 0) return "(root)";
  if (parts[0] === "src" || parts[0] === "apps" || parts[0] === "packages") {
    return parts.slice(0, Math.min(3, parts.length)).join("/");
  }
  return parts.slice(0, Math.min(2, parts.length)).join("/");
}

function detectRouterProfile(files: readonly GraphNodeRecord[]): string {
  const hasApp = files.some((f) => f.path.includes("/app/") || f.path.startsWith("app/"));
  const hasPages = files.some((f) => f.path.includes("/pages/") || f.path.startsWith("pages/"));
  if (hasApp && hasPages) return "Hybrid Next.js (App Router + Pages Router)";
  if (hasApp) return "Next.js App Router (RSC + Client Components)";
  if (hasPages) return "Next.js Pages Router";
  return "TypeScript Modular Application";
}

function buildLayerSummaries(prodFiles: readonly GraphNodeRecord[]): readonly WikiLayerRuleSummary[] {
  const counts = new Map<string, number>();
  for (const f of prodFiles) counts.set(f.layer, (counts.get(f.layer) ?? 0) + 1);
  const total = Math.max(1, prodFiles.length);
  const order = ["presentation", "api", "state", "logic", "data", "shared", "unknown"];
  return order
    .filter((l) => (counts.get(l) ?? 0) > 0)
    .map((layer) => ({
      layer,
      fileCount: counts.get(layer) ?? 0,
      sharePct: Number((((counts.get(layer) ?? 0) / total) * 100).toFixed(1)),
      allowedTargets: LAYER_RULES[layer] ?? ["shared"],
    }));
}

function indexSubsystemDepsAndSymbols(
  edges: DiagramSnapshotData["edges"],
  symbols: readonly CodeSymbolRecord[],
  fileToBucket: ReadonlyMap<string, string>
) {
  const outDeps = new Map<string, Set<string>>();
  const inDeps = new Map<string, Set<string>>();
  for (const e of edges) {
    if (e.meta.factual_barrel_hop || e.type === "route_wraps") continue;
    const sb = fileToBucket.get(e.source_id);
    const tb = fileToBucket.get(e.target_id);
    if (!sb || !tb || sb === tb) continue;
    if (!outDeps.has(sb)) outDeps.set(sb, new Set());
    if (!inDeps.has(tb)) inDeps.set(tb, new Set());
    outDeps.get(sb)!.add(tb);
    inDeps.get(tb)!.add(sb);
  }
  const symsByBucket = new Map<string, string[]>();
  for (const s of symbols) {
    if (!s.exported || !["class", "interface", "component", "function"].includes(s.kind)) continue;
    const b = fileToBucket.get(s.path);
    if (!b) continue;
    const list = symsByBucket.get(b) ?? [];
    if (list.length < 10 && !list.includes(s.name)) list.push(s.name);
    symsByBucket.set(b, list);
  }
  return { outDeps, inDeps, symsByBucket };
}

function buildSubsystems(
  prodFiles: readonly GraphNodeRecord[],
  edges: DiagramSnapshotData["edges"],
  symbols: readonly CodeSymbolRecord[]
): readonly WikiSubsystem[] {
  const byBucket = new Map<string, GraphNodeRecord[]>();
  const fileToBucket = new Map<string, string>();
  for (const f of prodFiles) {
    const b = moduleBucket(f.folder);
    fileToBucket.set(f.id, b);
    const list = byBucket.get(b) ?? [];
    list.push(f);
    byBucket.set(b, list);
  }
  const { outDeps, inDeps, symsByBucket } = indexSubsystemDepsAndSymbols(edges, symbols, fileToBucket);

  return [...byBucket.entries()]
    .map(([name, members]) => {
      const layerFreq = new Map<string, number>();
      for (const m of members) layerFreq.set(m.layer, (layerFreq.get(m.layer) ?? 0) + 1);
      const primaryLayer = [...layerFreq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "unknown";
      const totalLoc = members.reduce((acc, m) => acc + m.loc, 0);
      const violationCount = members.reduce((acc, m) => acc + m.violation_count, 0);
      const depsOut = [...(outDeps.get(name) ?? [])].sort();
      const depsIn = [...(inDeps.get(name) ?? [])].sort();
      const denom = depsOut.length + depsIn.length;
      const keyFiles = [...members]
        .sort((a, b) => Number(b.is_hub) - Number(a.is_hub) || b.loc - a.loc)
        .slice(0, 6)
        .map((m) => ({ path: m.path, role: m.role, loc: m.loc, isHub: m.is_hub, isGod: m.is_god }));
      return {
        id: `sub:${name}`, name, primaryLayer, fileCount: members.length, totalLoc, violationCount,
        instabilityAvg: denom > 0 ? Number((depsOut.length / denom).toFixed(2)) : 0,
        dependsOn: depsOut.slice(0, 10), dependedBy: depsIn.slice(0, 10),
        keyFiles, keySymbols: symsByBucket.get(name) ?? [],
      };
    })
    .sort((a, b) => b.fileCount - a.fileCount || a.name.localeCompare(b.name))
    .slice(0, 24);
}

export function synthesizeArchitectureWiki(params: {
  readonly data: DiagramSnapshotData;
  readonly metrics: RepoMetricsSummary;
  readonly findings: readonly FindingRecord[];
}): ArchitectureWikiModel {
  const { data, metrics, findings } = params;
  const prodFiles = data.nodes.filter((n) => n.kind === "file" && !n.is_test && !n.is_config);
  const outCountByFile = new Map<string, number>();
  for (const e of data.edges) if (!e.meta.factual_barrel_hop) outCountByFile.set(e.source_id, (outCountByFile.get(e.source_id) ?? 0) + 1);

  const entryRoles = new Set(["page", "layout", "route_handler", "middleware", "server_action"]);
  const entryPoints: WikiEntryPoint[] = prodFiles
    .filter((f) => f.is_entry_point || entryRoles.has(f.role))
    .sort((a, b) => a.path.localeCompare(b.path))
    .slice(0, 60)
    .map((f) => ({ path: f.path, role: f.role, zone: f.execution_zone, layer: f.layer, loc: f.loc, outgoingCount: outCountByFile.get(f.id) ?? 0 }));

  const fieldCountByEntity = new Map<string, number>();
  for (const fld of data.schemaFields) fieldCountByEntity.set(fld.entity_id, (fieldCountByEntity.get(fld.entity_id) ?? 0) + 1);

  const topClassesAndInterfaces = data.symbols
    .filter((s) => s.kind === "class" || s.kind === "interface" || s.kind === "enum")
    .sort((a, b) => Number(b.exported) - Number(a.exported) || a.name.localeCompare(b.name))
    .slice(0, 40)
    .map((s) => ({ name: s.name, kind: s.kind, path: s.path, extendsName: s.extends_name }));

  const routerProfile = detectRouterProfile(prodFiles);
  const layers = buildLayerSummaries(prodFiles);
  const subsystems = buildSubsystems(prodFiles, data.edges, data.symbols);
  const hubs = prodFiles.filter((f) => f.is_hub).slice(0, 12);
  const godModules = prodFiles.filter((f) => f.is_god).slice(0, 12);
  const topViolations = findings.filter((f) => f.severity === "critical" || f.severity === "high" || f.category === "architecture").slice(0, 30);

  const summaryText = `${data.repository.full_name} is a ${routerProfile} spanning ${prodFiles.length.toLocaleString()} production source files (${metrics.totalSloc.toLocaleString()} SLOC) across ${subsystems.length} primary subsystems, ${data.schemaEntities.length} database models, and ${entryPoints.length} detected entry points. Maintainability Index averages ${metrics.avgMi}/100 (Tech Debt grade ${metrics.techDebtRating}) with ${data.cycles.length} runtime circular dependencies.`;

  return {
    repositoryName: data.repository.full_name, branch: data.branch, commitSha: data.commitSha, graphHash: data.graphHash,
    summaryText, routerProfile, metrics, layers, entryPoints, subsystems, hubs, godModules, topViolations,
    cyclesCount: data.cycles.length, cyclePaths: data.cycles.slice(0, 12).map((c) => c.path),
    schemaEntityCount: data.schemaEntities.length,
    schemaEntities: data.schemaEntities.slice(0, 50).map((e) => ({ name: e.name, orm: e.orm, fieldCount: fieldCountByEntity.get(e.id) ?? 0, sourcePath: e.source_path })),
    topClassesAndInterfaces,
  };
}
