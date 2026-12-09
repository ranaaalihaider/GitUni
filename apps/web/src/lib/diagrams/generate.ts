import crypto from "node:crypto";
import type { DiagramDefinitionV1, DiagramOptions, DiagramType } from "@gituni/contracts";
import { checkDiagramAvailability } from "./availability";
import { buildComponentComposition, buildComponentModule, buildDependencyDiagram, buildFolderStructure, buildLayeredArchitecture, buildRouteStructure, type BuiltDiagramBody } from "./builders-wave1";
import { buildApiDataFlow, buildCircularDependencyDiagram, buildClassDiagram, buildErDiagram, buildScopedCallDiagram, buildServerClientBoundary } from "./builders-wave2";
import { buildApiRequestSequence, buildExternalPackagesDiagram, buildModuleInstabilityDiagram, buildStateHookFlow, buildTypeContractsDiagram } from "./builders-wave3";
import { applyComparisonOverlay, checkComparisonCompatibility } from "./compare-overlay";
import { buildStandardLegend } from "./scale-and-layout";
import { COMPARISON_SUPPORTED_TYPES, GENERATOR_VERSION, hashDiagramOptions, normalizeDiagramOptions, LAYOUT_SEED, type DiagramSnapshotData, type NormalizedDiagramOptions } from "./types";
import { verifyDiagramDefinition } from "./verify";

function dispatchBuilder(type: DiagramType, data: DiagramSnapshotData, opts: NormalizedDiagramOptions): BuiltDiagramBody {
  switch (type) {
    case "folder_structure": return buildFolderStructure(data, opts);
    case "dependency": return buildDependencyDiagram(data, opts);
    case "component_module": return buildComponentModule(data, opts);
    case "component_composition": return buildComponentComposition(data, opts);
    case "route_structure": return buildRouteStructure(data, opts);
    case "class": return buildClassDiagram(data, opts);
    case "call": return buildScopedCallDiagram(data, opts);
    case "er": return buildErDiagram(data);
    case "layered_architecture": return buildLayeredArchitecture(data, opts);
    case "circular_dependency": return buildCircularDependencyDiagram(data, opts);
    case "server_client_boundary": return buildServerClientBoundary(data, opts);
    case "api_data_flow": return buildApiDataFlow(data, opts);
    case "api_request_sequence": return buildApiRequestSequence(data, opts);
    case "external_packages": return buildExternalPackagesDiagram(data, opts);
    case "state_hook_flow": return buildStateHookFlow(data, opts);
    case "type_contracts": return buildTypeContractsDiagram(data, opts);
    case "module_instability": return buildModuleInstabilityDiagram(data, opts);
  }
}

function makeBaseMetadata(data: DiagramSnapshotData, opts: NormalizedDiagramOptions, optionsHash: string) {
  return {
    repository: data.repository, commit_sha: data.commitSha, branch: data.branch,
    graph_snapshot_id: data.graphSnapshotId, graph_hash: data.graphHash,
    extractor_version: data.extractorVersion, generator_version: GENERATOR_VERSION,
    options: opts, options_hash: optionsHash, generated_at: new Date(0).toISOString(),
    comparison: null, estimated: false, estimated_reasons: [] as readonly string[],
  };
}

function buildSingleDefinition(diagramType: DiagramType, data: DiagramSnapshotData, opts: NormalizedDiagramOptions, optionsHash: string): DiagramDefinitionV1 {
  const avail = checkDiagramAvailability(diagramType, data, opts);
  const baseMeta = makeBaseMetadata(data, opts, optionsHash);
  if (avail.status !== "available") {
    return {
      schema_version: "1.0", diagram_type: diagramType, status: avail.status, result: "none_found",
      unavailable: avail.status === "unavailable" ? { code: avail.unavailableCode ?? "UNAVAILABLE", reason: avail.unavailableReason ?? "Diagram unavailable." } : null,
      failure: null, metadata: baseMeta, view: { layout: { engine: "dot", direction: "TB", seed: LAYOUT_SEED }, color_mode: opts.colorMode },
      nodes: [], edges: [], groups: [], panels: [], unresolved: [],
      notes: avail.unavailableReason ? [{ kind: avail.status, text: avail.unavailableReason }] : [],
      legend: { items: [] }, stats: { total_nodes: 0, shown_nodes: 0, total_edges: 0, shown_edges: 0 }, summary: {},
    };
  }
  const body = dispatchBuilder(diagramType, data, opts);
  const hasViol = body.edges.some((e) => e.attrs.is_violation);
  const hasCycles = body.panels.length > 0 || body.nodes.some((n) => n.style.badges.includes("cycle"));
  const notes = data.tooSmall ? [{ kind: "too_small", text: "Too small for reliable assessment (< 15 analyzable files)." }, ...body.notes] : body.notes;
  return {
    schema_version: "1.0", diagram_type: diagramType, status: "available",
    result: body.nodes.length === 0 && body.panels.length === 0 ? "none_found" : "has_content",
    unavailable: null, failure: null,
    metadata: { ...baseMeta, estimated: body.estimatedReasons.length > 0, estimated_reasons: body.estimatedReasons },
    view: { layout: { engine: body.layoutEngine, direction: body.layoutDirection, seed: LAYOUT_SEED }, color_mode: opts.colorMode },
    nodes: body.nodes, edges: body.edges, groups: body.groups, panels: body.panels, unresolved: body.unresolved,
    notes, legend: { items: buildStandardLegend(opts.colorMode, hasViol, hasCycles) },
    stats: { total_nodes: body.totalNodes, shown_nodes: body.nodes.length, total_edges: body.totalEdges, shown_edges: body.edges.length },
    summary: {},
  };
}

export function generateDiagramDefinition(params: {
  readonly diagramType: DiagramType;
  readonly headData: DiagramSnapshotData;
  readonly baseData?: DiagramSnapshotData | null;
  readonly options?: DiagramOptions;
}): { readonly definition: DiagramDefinitionV1; readonly optionsHash: string; readonly definitionHash: string } {
  const opts = normalizeDiagramOptions(params.options);
  const optionsHash = hashDiagramOptions(opts);
  const { diagramType, headData, baseData } = params;

  if (baseData) {
    const incompat = !COMPARISON_SUPPORTED_TYPES.has(diagramType)
      ? "COMPARISON_NOT_SUPPORTED_FOR_TYPE"
      : checkComparisonCompatibility(baseData, headData);
    if (incompat) {
      const def: DiagramDefinitionV1 = {
        schema_version: "1.0", diagram_type: diagramType, status: "incompatible", result: "none_found",
        unavailable: { code: incompat, reason: `Snapshots cannot be compared (${incompat}). Reanalyze the older commit with the current extractor/config.` },
        failure: null,
        metadata: {
          repository: headData.repository, commit_sha: headData.commitSha, branch: headData.branch,
          graph_snapshot_id: headData.graphSnapshotId, graph_hash: headData.graphHash,
          extractor_version: headData.extractorVersion, generator_version: GENERATOR_VERSION,
          options: opts, options_hash: optionsHash, generated_at: new Date(0).toISOString(),
          comparison: { base_snapshot_id: baseData.graphSnapshotId, head_snapshot_id: headData.graphSnapshotId, compatible: false, incompatible_reason: incompat },
          estimated: false, estimated_reasons: [],
        },
        view: { layout: { engine: "dot", direction: "TB", seed: LAYOUT_SEED }, color_mode: opts.colorMode },
        nodes: [], edges: [], groups: [], panels: [], unresolved: [], notes: [], legend: { items: [] },
        stats: { total_nodes: 0, shown_nodes: 0, total_edges: 0, shown_edges: 0 }, summary: {},
      };
      return { definition: def, optionsHash, definitionHash: crypto.createHash("sha256").update(JSON.stringify(def)).digest("hex") };
    }
    const baseDef = buildSingleDefinition(diagramType, baseData, opts, optionsHash);
    const headDef = buildSingleDefinition(diagramType, headData, opts, optionsHash);
    const overlaid: DiagramDefinitionV1 = {
      ...applyComparisonOverlay(baseDef, headDef),
      metadata: {
        ...headDef.metadata,
        comparison: { base_snapshot_id: baseData.graphSnapshotId, head_snapshot_id: headData.graphSnapshotId, compatible: true, incompatible_reason: null },
      },
    };
    verifyDiagramDefinition(overlaid, headData, baseData);
    const definitionHash = crypto.createHash("sha256").update(JSON.stringify(overlaid)).digest("hex");
    return { definition: overlaid, optionsHash, definitionHash };
  }

  const def = buildSingleDefinition(diagramType, headData, opts, optionsHash);
  verifyDiagramDefinition(def, headData);
  const definitionHash = crypto.createHash("sha256").update(JSON.stringify(def)).digest("hex");
  return { definition: def, optionsHash, definitionHash };
}
