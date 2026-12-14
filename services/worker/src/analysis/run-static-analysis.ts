import ts from "typescript";
import type { CodeSymbolRecord, FileMetricRecord, FindingRecord, FindingSeverity, RepoMetricsSummary } from "@gituni/contracts";
import { discoverRepositoryFiles, type DiscoveryResult } from "../discovery/discover.ts";
import { resolveImportSpecifier } from "../discovery/tsconfig.ts";
import { parseSourceBundle, type ParsedFileBundle } from "../parse/extract-file.ts";
import { computeHalsteadMetrics, computeLocMetrics } from "../metrics/loc-and-halstead.ts";
import { analyzeFileAst, type FileAstMetrics } from "../metrics/complexity.ts";
import { computeDuplicationRatios } from "../metrics/duplication.ts";
import { computeImportGraphMetrics, type FileCouplingMetrics, type ResolvedImportEdge } from "../metrics/graph-metrics.ts";
import { loadThresholdsConfig } from "../smells/config.ts";
import { evaluateCodeSmells } from "../smells/rules.ts";
import { extractDatabaseSchemas, type ExtractedSchemaResult } from "../schema/extract-schema.ts";
import { buildSemanticExportIndex, isInferredTypeOnlyImport } from "./semantic.ts";
import { buildDependencyGraph, type BuiltDependencyGraph } from "../graph/build-graph.ts";
import { scanRepositorySecrets } from "../security/scan-secrets.ts";

export const EXTRACTOR_VERSION = "1.3.0";

export class StaticAnalysisError extends Error {
  readonly code: string;
  readonly isRetriable: boolean;
  constructor(code: string, message: string, isRetriable = false) {
    super(message);
    this.code = code;
    this.isRetriable = isRetriable;
  }
}

export interface FolderDesignMetric {
  readonly folder: string;
  readonly abstractness: number;
  readonly instability: number;
  readonly distanceFromMainSequence: number;
}

export interface StaticAnalysisOutput {
  readonly extractorVersion: string;
  readonly configVersion: string;
  readonly configHash: string;
  readonly configRawYaml: string;
  readonly discovery: DiscoveryResult;
  readonly fileMetrics: readonly Omit<FileMetricRecord, "snapshot_id">[];
  readonly symbols: readonly CodeSymbolRecord[];
  readonly findings: readonly FindingRecord[];
  readonly schema: ExtractedSchemaResult;
  readonly resolvedEdges: readonly ResolvedImportEdge[];
  readonly repoMetrics: RepoMetricsSummary;
  readonly folderDesignMetrics: readonly FolderDesignMetric[];
  readonly parseFailureCount: number;
  readonly stageTimingsMs: Readonly<Record<string, number>>;
  readonly dependencyGraph: BuiltDependencyGraph;
}

function buildResolvedEdges(bundles: readonly ParsedFileBundle[], discovery: DiscoveryResult): readonly ResolvedImportEdge[] {
  const fileSet = new Set(discovery.files.map((f) => f.path));
  const semantic = buildSemanticExportIndex(bundles);
  const edges: ResolvedImportEdge[] = [];
  for (const b of bundles) {
    if (b.parseStatus === "skipped") continue;
    for (const imp of b.imports) {
      const res = resolveImportSpecifier({ fromFile: b.file.path, specifier: imp.specifier, fileSet, tsConfigs: discovery.tsConfigs, workspaceEntries: discovery.workspaceEntries });
      if (res.kind !== "internal" || !res.targetPath || res.targetPath === b.file.path) continue;
      const inferredType = !imp.syntaxTypeOnly && isInferredTypeOnlyImport(imp.bindings, res.targetPath, semantic);
      edges.push({ source: b.file.path, target: res.targetPath, isTypeOnly: imp.syntaxTypeOnly || inferredType, isDynamic: imp.kind === "dynamic", line: imp.line });
    }
  }
  return edges;
}

function computeFolderDesignMetrics(files: readonly ParsedFileBundle[], edges: readonly ResolvedImportEdge[]): FolderDesignMetric[] {
  const folderOf = new Map(files.map(b => [b.file.path, b.file.folder]));
  const stats = new Map<string, { abstract: number; total: number; incoming: Set<string>; outgoing: Set<string> }>();
  for (const { file, sourceFile } of files) {
    const group = stats.get(file.folder) ?? { abstract: 0, total: 0, incoming: new Set<string>(), outgoing: new Set<string>() };
    for (const node of sourceFile.statements) {
      if (!ts.isClassDeclaration(node) && !ts.isInterfaceDeclaration(node)) continue;
      group.total++;
      if (ts.isInterfaceDeclaration(node) || node.modifiers?.some(m => m.kind === ts.SyntaxKind.AbstractKeyword)) group.abstract++;
    }
    stats.set(file.folder, group);
  }
  for (const edge of edges) {
    const src = folderOf.get(edge.source);
    const dst = folderOf.get(edge.target);
    if (src === undefined || dst === undefined || src === dst) continue;
    stats.get(src)!.outgoing.add(dst);
    stats.get(dst)!.incoming.add(src);
  }
  const results: FolderDesignMetric[] = [];
  for (const [folder, group] of stats) {
    const coupling = group.incoming.size + group.outgoing.size;
    // A and I are undefined for folders without classes/interfaces or external coupling.
    if (!group.total || !coupling) continue;
    const A = group.abstract / group.total;
    const I = group.outgoing.size / coupling;
    results.push({ folder: folder || ".", abstractness: Number(A.toFixed(4)), instability: Number(I.toFixed(4)), distanceFromMainSequence: Number(Math.abs(A + I - 1).toFixed(4)) });
  }
  return results.sort((a, b) => a.folder.localeCompare(b.folder));
}

function summarizeRepoMetrics(params: {
  readonly cognitiveSum: number;
  readonly fileMetrics: readonly Omit<FileMetricRecord, "snapshot_id">[];
  readonly findings: readonly FindingRecord[];
  readonly duplicationRatio: number;
  readonly tsStrict: boolean;
  readonly cycleCount: number;
  readonly longestChain: number;
  readonly folderCohesionAvg: number | null;
  readonly techDebtRatioEst: number;
  readonly techDebtRating: "A" | "B" | "C" | "D" | "E";
}): RepoMetricsSummary {
  const prod = params.fileMetrics.filter((f) => !f.is_test && !f.is_config && f.parse_status !== "skipped");
  const totalLoc = prod.reduce((s, f) => s + f.loc, 0);
  const totalSloc = prod.reduce((s, f) => s + f.sloc, 0);
  const totalComments = prod.reduce((s, f) => s + f.comment_lines, 0);
  const fnCount = prod.reduce((s, f) => s + f.function_count, 0);
  const ccSum = prod.reduce((s, f) => s + f.cc_sum, 0);
  const counts: Record<FindingSeverity, number> = { info: 0, low: 0, medium: 0, high: 0, critical: 0 };
  for (const f of params.findings) counts[f.severity] += 1;

  return {
    totalLoc, totalSloc,
    avgCc: fnCount > 0 ? Number((ccSum / fnCount).toFixed(2)) : 0,
    maxCc: prod.length > 0 ? Math.max(...prod.map((f) => f.cc_max)) : 0,
    avgCognitive: fnCount > 0 ? Number((params.cognitiveSum / fnCount).toFixed(2)) : 0,
    avgMi: prod.length > 0 ? Number((prod.reduce((s, f) => s + f.maintainability_index, 0) / prod.length).toFixed(2)) : 100,
    commentRatio: totalLoc > 0 ? Number((totalComments / totalLoc).toFixed(4)) : 0,
    duplicationRatio: params.duplicationRatio, anyCount: prod.reduce((s, f) => s + f.any_count, 0),
    tsStrict: params.tsStrict, filesOver300Loc: prod.filter((f) => f.loc > 300).length,
    cycleCount: params.cycleCount, longestDependencyChain: params.longestChain,
    techDebtRatioEst: params.techDebtRatioEst, techDebtRating: params.techDebtRating,
    folderCohesionAvg: params.folderCohesionAvg, findingsBySeverity: counts,
  };
}

function buildFileMetricRow(b: ParsedFileBundle, ast: FileAstMetrics, dupRatio: number, c: FileCouplingMetrics): Omit<FileMetricRecord, "snapshot_id"> {
  const loc = computeLocMetrics(b.sourceText);
  const hal = computeHalsteadMetrics(b.sourceText);
  return {
    path: b.file.path, folder: b.file.folder, ext: b.file.ext, workspace_package: b.file.workspacePackage,
    is_test: b.file.isTest, is_config: b.file.isConfig, is_barrel: b.isBarrel, is_entry_point: b.isEntryPoint,
    directive: b.directive, role: b.role, content_hash: b.contentHash,
    loc: loc.loc, sloc: loc.sloc, comment_lines: loc.commentLines, blank_lines: loc.blankLines,
    function_count: ast.functionCount, class_count: ast.classCount, component_count: ast.componentCount,
    export_count: b.exportCount, import_count: b.imports.length,
    cc_avg: ast.ccAvg, cc_max: ast.ccMax, cc_sum: ast.ccSum, cognitive_avg: ast.cognitiveAvg, cognitive_max: ast.cognitiveMax,
    max_nesting: ast.maxNesting, longest_function_loc: ast.longestFunctionLoc, max_params: ast.maxParams,
    max_statements: ast.maxStatements, max_nested_callbacks: ast.maxNestedCallbacks,
    halstead_volume: hal.volume, halstead_difficulty: hal.difficulty, halstead_effort: hal.effort,
    maintainability_index: ast.maintainabilityIndex, comment_ratio: loc.commentRatio, duplication_ratio: dupRatio,
    any_count: ast.anyCount, ts_ignore_count: ast.tsIgnoreCount, ts_expect_error_count: ast.tsExpectErrorCount,
    non_null_count: ast.nonNullCount, hooks_used: ast.hooksUsed, props_count_max: ast.propsCountMax,
    fan_in: c.fanIn, fan_out: c.fanOut, instability: c.instability, cbo: c.cbo, depth_from_entry: c.depthFromEntry,
    lcom4_max: ast.lcom4Max, wmc_max: ast.wmcMax, has_matching_test: b.file.hasMatchingTest, parse_status: b.parseStatus,
  };
}

function collectAstAndMetrics(
  bundles: readonly ParsedFileBundle[],
  perFileDup: ReadonlyMap<string, number>,
  perFileCoupling: ReadonlyMap<string, FileCouplingMetrics>
) {
  const fileMetrics: Array<Omit<FileMetricRecord, "snapshot_id">> = [];
  const symbols: CodeSymbolRecord[] = [];
  const symbolsByFile = new Map<string, readonly CodeSymbolRecord[]>();
  let cognitiveSum = 0;
  const unusedByFile = new Map<string, ReadonlyArray<{ readonly name: string; readonly line: number }>>();
  for (const b of bundles) {
    const ast = analyzeFileAst(b.file.path, b.sourceFile, b.sourceText);
    if (!b.file.isTest && !b.file.isConfig && b.parseStatus !== "skipped") cognitiveSum += ast.cognitiveSum;
    symbolsByFile.set(b.file.path, ast.symbols);
    unusedByFile.set(b.file.path, b.unusedImportLines);
    symbols.push(...ast.symbols);
    const c = perFileCoupling.get(b.file.path) ?? { fanIn: 0, fanOut: 0, instability: 0, cbo: 0, depthFromEntry: null };
    fileMetrics.push(buildFileMetricRow(b, ast, perFileDup.get(b.file.path) ?? 0, c));
  }
  return { fileMetrics, symbols, symbolsByFile, unusedByFile, cognitiveSum };
}

export function analyzeLocalDirectory(repoRoot: string): StaticAnalysisOutput {
  const t0 = Date.now();
  const config = loadThresholdsConfig();
  const discovery = discoverRepositoryFiles(repoRoot);
  const tDisc = Date.now();

  const bundles = discovery.files.map(parseSourceBundle);
  const parseFailureCount = bundles.filter((b) => b.parseStatus === "skipped").length;
  if (bundles.length > 0 && parseFailureCount / bundles.length > 0.3) {
    throw new StaticAnalysisError("TOO_MANY_PARSE_FAILURES", `Over 30% of source files (${parseFailureCount}/${bundles.length}) failed parsing.`, false);
  }
  const tParse = Date.now();

  const resolvedEdges = buildResolvedEdges(bundles, discovery);
  const production = bundles.filter((b) => !b.file.isTest && !b.file.isConfig && b.parseStatus !== "skipped");
  const graph = computeImportGraphMetrics({
    nodes: production.map((b) => b.file.path),
    entryPoints: production.filter((b) => b.isEntryPoint).map((b) => b.file.path),
    folderByFile: new Map(bundles.map((b) => [b.file.path, b.file.folder])),
    edges: resolvedEdges,
  });
  const dup = computeDuplicationRatios(bundles.filter((b) => !b.file.isTest && !b.file.isConfig && b.parseStatus !== "skipped").map((b) => ({ path: b.file.path, sourceText: b.sourceText })));
  const { fileMetrics, symbols, symbolsByFile, unusedByFile, cognitiveSum } = collectAstAndMetrics(bundles, dup.perFileRatio, graph.perFile);
  const smells = evaluateCodeSmells({ files: fileMetrics, symbolsByFile, unusedImportsByFile: unusedByFile, cycles: graph.cycles, repoDuplicationRatio: dup.repoRatio, tsStrict: discovery.workspaceInfo.tsStrict, config });
  const tMetrics = Date.now();
  const schema = extractDatabaseSchemas(repoRoot, discovery.schemaCandidatePaths);
  const tSchema = Date.now();
  const repoMetrics = summarizeRepoMetrics({ fileMetrics, cognitiveSum, findings: smells.findings, duplicationRatio: dup.repoRatio, tsStrict: discovery.workspaceInfo.tsStrict, cycleCount: graph.cycles.length, longestChain: graph.longestChain, folderCohesionAvg: graph.folderCohesionAvg, techDebtRatioEst: smells.techDebtRatioEst, techDebtRating: smells.techDebtRating });
  const dependencyGraph = buildDependencyGraph({
    bundles, discovery, fileMetrics, symbols, m3Findings: smells.findings,
    schema, repoMetrics, extractorVersion: EXTRACTOR_VERSION, m3ConfigHash: config.configHash,
  });
  const secretFindings = scanRepositorySecrets(repoRoot, [...bundles, ...discovery.fixtureFiles.map(parseSourceBundle)]);
  const allFindings = [...secretFindings, ...smells.findings, ...dependencyGraph.findings];
  if (discovery.architecture.invalid) allFindings.push({
    source_module: 4, category: "architecture", severity: "info", rule_id: "AR-CONFIG",
    title: "Invalid architecture configuration", path: "package.json", line_start: 1, line_end: 1,
    message: "Check gituni.architecture in package.json. Default rules were used.", estimated: false, evidence: {},
  });
  const combinedConfigHash = `${config.configHash.slice(0, 32)}${dependencyGraph.configHashPart.slice(0, 32)}`;

  return {
    extractorVersion: EXTRACTOR_VERSION, configVersion: config.version, configHash: combinedConfigHash, configRawYaml: config.rawYaml,
    discovery, fileMetrics, symbols, findings: allFindings, schema, resolvedEdges,
    folderDesignMetrics: computeFolderDesignMetrics(production, resolvedEdges), parseFailureCount,
    repoMetrics: summarizeRepoMetrics({ fileMetrics, cognitiveSum, findings: allFindings, duplicationRatio: dup.repoRatio, tsStrict: discovery.workspaceInfo.tsStrict, cycleCount: dependencyGraph.cycles.length, longestChain: graph.longestChain, folderCohesionAvg: graph.folderCohesionAvg, techDebtRatioEst: smells.techDebtRatioEst, techDebtRating: smells.techDebtRating }),
    stageTimingsMs: { discovering_ms: tDisc - t0, parsing_ms: tParse - tDisc, metrics_ms: tMetrics - tParse, schema_ms: tSchema - tMetrics, graph_ms: dependencyGraph.graphMs },
    dependencyGraph,
  };
}
