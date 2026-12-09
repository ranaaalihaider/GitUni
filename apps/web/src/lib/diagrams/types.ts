import crypto from "node:crypto";
import type {
  CodeSymbolRecord,
  DiagramColorMode,
  DiagramDetailLevel,
  DiagramOptions,
  DiagramType,
  FindingSeverity,
  GraphCycleRecord,
  GraphEdgeRecord,
  GraphFolderRecord,
  GraphNodeRecord,
  GraphUnresolvedRecord,
} from "@gituni/contracts";

export const GENERATOR_VERSION = "1.3.0";
export const NODE_CAP = 150;
export const MERMAID_MAX_NODES = 300;
export const LAYOUT_SEED = 42;

export const ALL_DIAGRAM_TYPES: readonly DiagramType[] = [
  "folder_structure",
  "dependency",
  "component_module",
  "component_composition",
  "route_structure",
  "class",
  "call",
  "er",
  "layered_architecture",
  "circular_dependency",
  "server_client_boundary",
  "api_data_flow",
  "api_request_sequence",
  "external_packages",
  "state_hook_flow",
  "type_contracts",
  "module_instability",
];

export const COMPARISON_SUPPORTED_TYPES: ReadonlySet<DiagramType> = new Set([
  "folder_structure",
  "dependency",
  "component_module",
  "er",
  "layered_architecture",
  "circular_dependency",
]);

export const DIAGRAM_LABELS: Readonly<Record<DiagramType, { readonly code: string; readonly title: string; readonly subtitle: string }>> = {
  folder_structure: { code: "DG-01", title: "Folder Structure", subtitle: "Directory tree with file counts and risk markers" },
  dependency: { code: "DG-02", title: "Dependency Graph", subtitle: "Directed imports weighted by reference count" },
  component_module: { code: "DG-03", title: "Component / Module", subtitle: "Feature & community boxes with inter-module edges" },
  component_composition: { code: "DG-04", title: "Component Composition", subtitle: "JSX render & custom hook tree across UI files" },
  route_structure: { code: "DG-05", title: "Route / Page Structure", subtitle: "Next.js App & Pages router hierarchy + middleware" },
  class: { code: "DG-06", title: "Class & Interface", subtitle: "UML classes, interfaces, enums & inheritance contracts" },
  call: { code: "DG-07", title: "Scoped Call Graph", subtitle: "Function call neighborhood from a chosen start file" },
  er: { code: "DG-08", title: "Entity-Relationship", subtitle: "Parsed Prisma / Drizzle / SQL / ORM database schema" },
  layered_architecture: { code: "DG-09", title: "Layered Architecture", subtitle: "Architectural bands with violation highlights" },
  circular_dependency: { code: "DG-10", title: "Circular Dependencies", subtitle: "Strongly connected runtime cycle panels" },
  server_client_boundary: { code: "DG-11", title: "Server / Client Boundary", subtitle: "RSC vs Client zones and boundary crossings" },
  api_data_flow: { code: "DG-12", title: "API & Data Flow", subtitle: "UI → fetch/action → API/logic → database models" },
  api_request_sequence: { code: "DG-13", title: "API Request Sequence", subtitle: "UML sequence trace: Client → API/Action → Logic → DB" },
  external_packages: { code: "DG-14", title: "External Packages", subtitle: "Third-party npm dependencies & layer boundary leaks" },
  state_hook_flow: { code: "DG-15", title: "React State & Hooks", subtitle: "Context providers, stores, custom hooks & UI consumers" },
  type_contracts: { code: "DG-16", title: "TypeScript Contracts", subtitle: "Type-only import contracts & shared DTO boundaries" },
  module_instability: { code: "DG-17", title: "Coupling & Instability", subtitle: "Robert C. Martin fan-in/fan-out instability (I) map" },
};

export const LAYER_PALETTE: Readonly<Record<string, string>> = {
  presentation: "#0969DA",
  state: "#8250DF",
  logic: "#1A7F37",
  data: "#9A6700",
  api: "#0E7490",
  shared: "#6E7781",
  unknown: "#AFB8C1",
};

export const VIOLATION_PALETTE: Readonly<Record<FindingSeverity, string>> = {
  critical: "#82071E",
  high: "#CF222E",
  medium: "#D97706",
  low: "#9A6700",
  info: "#6E7781",
};

export const DIFF_PALETTE = {
  added: "#1A7F37",
  removed: "#CF222E",
  modified: "#D97706",
  unchanged: "#8C959F",
} as const;

export interface SchemaEntityRow {
  readonly id: string;
  readonly orm: string;
  readonly name: string;
  readonly kind: string;
  readonly source_path: string;
  readonly start_line: number;
}

export interface SchemaFieldRow {
  readonly entity_id: string;
  readonly name: string;
  readonly data_type: string;
  readonly is_pk: boolean;
  readonly is_nullable: boolean;
  readonly is_unique: boolean;
  readonly is_list: boolean;
}

export interface SchemaRelationRow {
  readonly id: string;
  readonly from_entity: string;
  readonly to_entity: string;
  readonly from_fields: readonly string[];
  readonly to_fields: readonly string[];
  readonly cardinality: string;
  readonly kind: string;
  readonly source_path: string;
  readonly line: number;
}

export interface DiagramSnapshotData {
  readonly repository: { readonly id: string; readonly full_name: string; readonly is_private: boolean };
  readonly analysisSnapshotId: string;
  readonly commitSha: string;
  readonly branch: string;
  readonly extractorVersion: string;
  readonly configHash: string;
  readonly tooSmall: boolean;
  readonly graphSnapshotId: string;
  readonly schemaVersion: string;
  readonly graphHash: string;
  readonly nodes: readonly GraphNodeRecord[];
  readonly edges: readonly GraphEdgeRecord[];
  readonly folders: readonly GraphFolderRecord[];
  readonly unresolved: readonly GraphUnresolvedRecord[];
  readonly cycles: readonly GraphCycleRecord[];
  readonly symbols: readonly CodeSymbolRecord[];
  readonly schemaEntities: readonly SchemaEntityRow[];
  readonly schemaFields: readonly SchemaFieldRow[];
  readonly schemaRelations: readonly SchemaRelationRow[];
}

export interface NormalizedDiagramOptions {
  readonly detailLevel: DiagramDetailLevel;
  readonly colorMode: DiagramColorMode;
  readonly showTests: boolean;
  readonly showTypeOnly: boolean;
  readonly showExternal: boolean;
  readonly folders: readonly string[];
  readonly layers: readonly string[];
  readonly features: readonly string[];
  readonly edgeTypes: readonly string[];
  readonly minSeverity: FindingSeverity | null;
  readonly expandedGroups: readonly string[];
  readonly startNodeId: string | null;
  readonly callDepth: number;
  readonly groupBy: "folder" | "community";
}

function sortedCopy(arr: readonly string[] | undefined): readonly string[] {
  return arr ? [...arr].sort() : [];
}

export function normalizeDiagramOptions(opts?: DiagramOptions): NormalizedDiagramOptions {
  const o = opts ?? {};
  return {
    detailLevel: o.detailLevel === "file" ? "file" : "folder",
    colorMode: o.colorMode === "risk" || o.colorMode === "role" ? o.colorMode : "layer",
    showTests: Boolean(o.showTests),
    showTypeOnly: Boolean(o.showTypeOnly),
    showExternal: Boolean(o.showExternal),
    folders: sortedCopy(o.folders),
    layers: sortedCopy(o.layers),
    features: sortedCopy(o.features),
    edgeTypes: sortedCopy(o.edgeTypes),
    minSeverity: o.minSeverity ?? null,
    expandedGroups: sortedCopy(o.expandedGroups),
    startNodeId: o.startNodeId ?? null,
    callDepth: Math.max(1, Math.min(4, o.callDepth ?? 2)),
    groupBy: o.groupBy === "community" ? "community" : "folder",
  };
}

export function hashDiagramOptions(opts: NormalizedDiagramOptions): string {
  return crypto.createHash("sha256").update(JSON.stringify(opts)).digest("hex").slice(0, 24);
}
