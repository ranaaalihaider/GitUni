import type { FindingSeverity } from "./analysis";

export type GraphNodeKind = "file" | "external_package" | "db_model";
export type GraphLayer = "presentation" | "state" | "logic" | "data" | "api" | "shared" | "unknown";
export type GraphExecutionZone = "client" | "server" | "shared" | "unknown";

export type GraphEdgeType =
  | "imports_runtime"
  | "imports_type"
  | "imports_dynamic"
  | "reexports"
  | "calls"
  | "renders"
  | "uses_hook"
  | "extends"
  | "implements"
  | "api_call"
  | "server_action_call"
  | "context_use"
  | "db_access"
  | "external_use"
  | "route_wraps";

export type GraphUnresolvedKind =
  | "dynamic_import_nonliteral"
  | "api_call_unmatched"
  | "api_call_ambiguous"
  | "call_unresolved"
  | "alias_unresolved"
  | "require_nonliteral"
  | "other";

export interface EdgeEvidenceItem {
  readonly file: string;
  readonly line: number;
}

export interface GraphNodeRecord {
  readonly graph_snapshot_id?: string;
  readonly id: string;
  readonly kind: GraphNodeKind;
  readonly path: string;
  readonly label: string;
  readonly folder: string;
  readonly loc: number;
  readonly function_count: number;
  readonly export_count: number;
  readonly import_count: number;
  readonly is_test: boolean;
  readonly is_config: boolean;
  readonly is_barrel: boolean;
  readonly is_entry_point: boolean;
  readonly directive: string;
  readonly execution_zone: GraphExecutionZone;
  readonly role: string;
  readonly layer: GraphLayer;
  readonly layer_confidence: number;
  readonly layer_reason: string;
  readonly layer_conflict_note: string | null;
  readonly community_id: number | null;
  readonly features_raw: Readonly<Record<string, number | null>>;
  readonly features_norm: Readonly<Record<string, number>>;
  readonly violation_count: number;
  readonly violation_score: number;
  readonly in_cycle: boolean;
  readonly cycle_ids: readonly number[];
  readonly is_hub: boolean;
  readonly is_god: boolean;
  readonly is_dead: boolean;
  readonly exports_db_client: boolean;
  readonly server_only_markers: readonly string[];
  readonly workspace_package: string;
}

export interface GraphEdgeRecord {
  readonly graph_snapshot_id?: string;
  readonly id: string;
  readonly source_id: string;
  readonly target_id: string;
  readonly type: GraphEdgeType;
  readonly weight: number;
  readonly is_type_only: boolean;
  readonly is_dynamic: boolean;
  readonly via_barrel: boolean;
  readonly crosses_folder: boolean;
  readonly crosses_feature: boolean;
  readonly crosses_server_client: boolean;
  readonly is_violation: boolean;
  readonly violation_type: string | null;
  readonly severity: FindingSeverity | null;
  readonly violation_reason: string | null;
  readonly is_estimated: boolean;
  readonly evidence: readonly EdgeEvidenceItem[];
  readonly meta: Readonly<Record<string, unknown>>;
}

export interface GraphFolderRecord {
  readonly graph_snapshot_id?: string;
  readonly path: string;
  readonly parent_path: string | null;
  readonly depth: number;
  readonly file_count: number;
  readonly total_file_count: number;
}

export interface GraphUnresolvedRecord {
  readonly graph_snapshot_id?: string;
  readonly id: string;
  readonly source_id: string;
  readonly kind: GraphUnresolvedKind;
  readonly expression_text: string;
  readonly reason: string;
  readonly file: string;
  readonly line: number;
}

export interface GraphCycleRecord {
  readonly graph_snapshot_id?: string;
  readonly cycle_id: number;
  readonly size: number;
  readonly node_ids: readonly string[];
  readonly path: readonly string[];
  readonly edge_ids: readonly string[];
  readonly through_barrel: boolean;
  readonly includes_dynamic: boolean;
}

export interface GraphSnapshotRecord {
  readonly id: string;
  readonly analysis_snapshot_id: string;
  readonly schema_version: string;
  readonly graph_hash: string;
  readonly node_count: number;
  readonly edge_count: number;
  readonly unresolved_count: number;
  readonly repo_vector: Readonly<Record<string, number>>;
  readonly normalization_stats: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly gnn_export_path: string | null;
  readonly gnn_export_sha256: string | null;
  readonly depcruise_report: Readonly<Record<string, unknown>>;
  readonly analysis_summary: Readonly<Record<string, unknown>>;
  readonly layer_summary: Readonly<Record<string, number>>;
  readonly created_at: string;
}

export interface GraphDiffPayload {
  readonly compatible: boolean;
  readonly incompatibleReason: string | null;
  readonly nodesAdded: readonly string[];
  readonly nodesRemoved: readonly string[];
  readonly nodesModified: readonly string[];
  readonly edgesAdded: readonly string[];
  readonly edgesRemoved: readonly string[];
  readonly edgesModified: readonly string[];
  readonly violationsNew: number;
  readonly violationsResolved: number;
  readonly cyclesNew: number;
  readonly cyclesBroken: number;
  readonly metricDeltas: Readonly<Record<string, number>>;
}

export interface GraphDiffRecord {
  readonly id: string;
  readonly base_graph_snapshot_id: string;
  readonly head_graph_snapshot_id: string;
  readonly compatible: boolean;
  readonly incompatible_reason: string | null;
  readonly diff: GraphDiffPayload;
  readonly diff_hash: string;
  readonly created_at: string;
}
