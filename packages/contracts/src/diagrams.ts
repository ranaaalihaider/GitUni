import type { EdgeEvidenceItem, FindingSeverity } from "./index";

export type DiagramType =
  | "folder_structure"
  | "dependency"
  | "component_module"
  | "component_composition"
  | "route_structure"
  | "class"
  | "call"
  | "er"
  | "layered_architecture"
  | "circular_dependency"
  | "server_client_boundary"
  | "api_data_flow"
  | "api_request_sequence"
  | "external_packages"
  | "state_hook_flow"
  | "type_contracts"
  | "module_instability";

export type DiagramStatus = "available" | "unavailable" | "failed" | "needs_input" | "incompatible";
export type DiagramResultKind = "has_content" | "none_found";
export type DiagramColorMode = "layer" | "risk" | "role";
export type DiagramDetailLevel = "folder" | "file";
export type DiagramDiffStatus = "added" | "removed" | "modified" | "unchanged" | null;
export type DiagramExportFormat = "svg" | "png" | "mermaid" | "dot";

export interface DiagramOptions {
  readonly detailLevel?: DiagramDetailLevel;
  readonly colorMode?: DiagramColorMode;
  readonly showTests?: boolean;
  readonly showTypeOnly?: boolean;
  readonly showExternal?: boolean;
  readonly folders?: readonly string[];
  readonly layers?: readonly string[];
  readonly features?: readonly string[];
  readonly edgeTypes?: readonly string[];
  readonly minSeverity?: FindingSeverity | null;
  readonly expandedGroups?: readonly string[];
  readonly startNodeId?: string | null;
  readonly callDepth?: number;
  readonly groupBy?: "folder" | "community";
}

export interface DiagramNode {
  readonly id: string;
  readonly kind: "file" | "folder" | "group" | "entity" | "class" | "external" | "zone";
  readonly label: string;
  readonly group: string | null;
  readonly position: { readonly x: number; readonly y: number };
  readonly size: number;
  readonly style: {
    readonly fill: string;
    readonly stroke: string;
    readonly shape: "round-rectangle" | "rectangle" | "ellipse" | "diamond" | "barrel" | "hexagon";
    readonly dash: boolean;
    readonly opacity: number;
    readonly badges: readonly string[];
  };
  readonly attrs: Readonly<Record<string, unknown>>;
  readonly source_ids: readonly string[];
  readonly diff_status: DiagramDiffStatus;
}

export interface DiagramEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly kind: string;
  readonly weight: number;
  readonly count: number;
  readonly style: {
    readonly color: string;
    readonly width: number;
    readonly dash: boolean;
    readonly arrow: "triangle" | "vee" | "tee" | "none";
  };
  readonly attrs: {
    readonly is_violation: boolean;
    readonly is_estimated?: boolean;
    readonly severity: FindingSeverity | null;
    readonly reason: string | null;
    readonly evidence: readonly EdgeEvidenceItem[];
    readonly label?: string;
  };
  readonly underlying_edge_ids: readonly string[];
  readonly diff_status: DiagramDiffStatus;
}

export interface DiagramGroup {
  readonly id: string;
  readonly label: string;
  readonly kind: "folder" | "community" | "layer" | "zone";
  readonly member_count: number;
  readonly expanded: boolean;
}

export interface DiagramPanel {
  readonly id: string;
  readonly title: string;
  readonly node_ids: readonly string[];
  readonly edge_ids: readonly string[];
  readonly cycle_path: readonly string[];
  readonly through_barrel: boolean;
}

export interface DiagramLegendItem {
  readonly kind: "color" | "line" | "badge";
  readonly label: string;
  readonly value: string;
}

export interface DiagramDefinitionV1 {
  readonly schema_version: "1.0";
  readonly diagram_type: DiagramType;
  readonly status: DiagramStatus;
  readonly result: DiagramResultKind;
  readonly unavailable: { readonly code: string; readonly reason: string } | null;
  readonly failure: { readonly code: string; readonly message: string } | null;
  readonly metadata: {
    readonly repository: { readonly id: string; readonly full_name: string; readonly is_private: boolean };
    readonly commit_sha: string;
    readonly branch: string;
    readonly graph_snapshot_id: string;
    readonly graph_hash: string;
    readonly extractor_version: string;
    readonly generator_version: string;
    readonly options: Required<Pick<DiagramOptions, "detailLevel" | "colorMode" | "showTests" | "showTypeOnly" | "showExternal">> & DiagramOptions;
    readonly options_hash: string;
    readonly generated_at: string;
    readonly comparison: {
      readonly base_snapshot_id: string;
      readonly head_snapshot_id: string;
      readonly compatible: boolean;
      readonly incompatible_reason: string | null;
    } | null;
    readonly estimated: boolean;
    readonly estimated_reasons: readonly string[];
  };
  readonly view: {
    readonly layout: { readonly engine: string; readonly direction: "TB" | "LR" | "CIRCULAR"; readonly seed: number };
    readonly color_mode: DiagramColorMode;
  };
  readonly nodes: readonly DiagramNode[];
  readonly edges: readonly DiagramEdge[];
  readonly groups: readonly DiagramGroup[];
  readonly panels: readonly DiagramPanel[];
  readonly unresolved: ReadonlyArray<{ readonly id: string; readonly kind: string; readonly expression_text: string; readonly reason: string; readonly file: string; readonly line: number }>;
  readonly notes: ReadonlyArray<{ readonly kind: string; readonly text: string }>;
  readonly legend: { readonly items: readonly DiagramLegendItem[] };
  readonly stats: { readonly total_nodes: number; readonly shown_nodes: number; readonly total_edges: number; readonly shown_edges: number };
  readonly summary: Readonly<Record<string, unknown>>;
}

export interface DiagramDefinitionRecord {
  readonly id: string;
  readonly graph_snapshot_id: string;
  readonly compare_graph_snapshot_id: string | null;
  readonly diagram_type: DiagramType;
  readonly options: DiagramOptions;
  readonly options_hash: string;
  readonly generator_version: string;
  readonly status: DiagramStatus;
  readonly unavailable_code: string | null;
  readonly unavailable_reason: string | null;
  readonly failure_reason: string | null;
  readonly definition: DiagramDefinitionV1;
  readonly definition_hash: string;
  readonly estimated: boolean;
  readonly created_by: string;
  readonly created_at: string;
}
