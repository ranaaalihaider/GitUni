import type { GraphEdgeRecord, GraphNodeRecord } from "@gituni/contracts";
import type { DiagramSnapshotData } from "../types";

export function makeNode(id: string, overrides: Partial<GraphNodeRecord> = {}): GraphNodeRecord {
  const folder = id.includes("/") ? id.slice(0, id.lastIndexOf("/")) : "";
  return {
    id, kind: "file", path: id, label: id.split("/").pop() ?? id, folder, loc: 40, function_count: 2, export_count: 1, import_count: 1,
    is_test: false, is_config: false, is_barrel: false, is_entry_point: false, directive: "none", execution_zone: "server",
    role: "service", layer: "logic", layer_confidence: 0.9, layer_reason: "test fixture", layer_conflict_note: null,
    community_id: 0, features_raw: { fan_in: 1, fan_out: 1 }, features_norm: {}, violation_count: 0, violation_score: 0,
    in_cycle: false, cycle_ids: [], is_hub: false, is_god: false, is_dead: false, exports_db_client: false, server_only_markers: [], workspace_package: ".",
    ...overrides,
  };
}

export function makeEdge(id: string, source: string, target: string, overrides: Partial<GraphEdgeRecord> = {}): GraphEdgeRecord {
  return {
    id, source_id: source, target_id: target, type: "imports_runtime", weight: 1, is_type_only: false, is_dynamic: false,
    via_barrel: false, crosses_folder: true, crosses_feature: false, crosses_server_client: false,
    is_violation: false, violation_type: null, severity: null, violation_reason: null, is_estimated: false,
    evidence: [{ file: source, line: 1 }], meta: {},
    ...overrides,
  };
}

export function makeRichSnapshot(overrides: Partial<DiagramSnapshotData> = {}): DiagramSnapshotData {
  const nodes: GraphNodeRecord[] = [
    makeNode("src/app/layout.tsx", { role: "layout", layer: "presentation", is_entry_point: true }),
    makeNode("src/app/page.tsx", { role: "page", layer: "presentation", is_entry_point: true, directive: "use client", execution_zone: "client" }),
    makeNode("src/components/Card.tsx", { role: "component", layer: "presentation", directive: "use client", execution_zone: "client" }),
    makeNode("src/app/api/users/route.ts", { role: "route_handler", layer: "api", is_entry_point: true }),
    makeNode("src/services/userService.ts", { role: "service", layer: "logic" }),
    makeNode("src/db/client.ts", { role: "service", layer: "data", exports_db_client: true }),
    makeNode("src/models/Base.ts", { role: "service", layer: "shared" }),
    makeNode("src/models/ChildA.ts", { role: "service", layer: "shared" }),
    makeNode("src/models/ChildB.ts", { role: "service", layer: "shared" }),
    makeNode("src/hooks/useUsers.ts", { role: "hook", layer: "state", directive: "use client", execution_zone: "client" }),
    makeNode("db:prisma:User", { kind: "db_model", label: "User", layer: "data", role: "data" }),
    makeNode("ext:zod", { kind: "external_package", label: "zod", layer: "shared", role: "external" }),
  ];
  const edges: GraphEdgeRecord[] = [
    makeEdge("e1", "src/app/layout.tsx", "src/app/page.tsx", { type: "route_wraps" }),
    makeEdge("e2", "src/app/page.tsx", "src/components/Card.tsx", { type: "renders" }),
    makeEdge("e3", "src/components/Card.tsx", "src/app/api/users/route.ts", { type: "api_call" }),
    makeEdge("e4", "src/app/api/users/route.ts", "src/services/userService.ts", { type: "calls" }),
    makeEdge("e5", "src/services/userService.ts", "db:prisma:User", { type: "db_access" }),
    makeEdge("e6", "src/app/page.tsx", "src/db/client.ts", { type: "imports_runtime", is_violation: true, violation_type: "CLIENT_DB_ACCESS", severity: "critical", violation_reason: "Client imports DB" }),
    makeEdge("e7", "src/models/ChildA.ts", "src/models/Base.ts", { type: "extends" }),
    makeEdge("e8", "src/models/ChildB.ts", "src/models/Base.ts", { type: "extends" }),
    makeEdge("e9", "src/services/userService.ts", "src/db/client.ts", { type: "imports_runtime" }),
    makeEdge("e10", "src/db/client.ts", "src/services/userService.ts", { type: "imports_runtime" }),
    makeEdge("e11", "src/components/Card.tsx", "src/hooks/useUsers.ts", { type: "uses_hook" }),
    makeEdge("e12", "src/services/userService.ts", "ext:zod", { type: "external_use" }),
    makeEdge("e13", "src/components/Card.tsx", "src/models/Base.ts", { type: "imports_type", is_type_only: true }),
  ];
  return {
    repository: { id: "repo-1", full_name: "org/app", is_private: false },
    analysisSnapshotId: "snap-head", commitSha: "a".repeat(40), branch: "main",
    extractorVersion: "1.0.0", configHash: "cfg-hash-1", tooSmall: false,
    graphSnapshotId: "gs-head", schemaVersion: "1.0.0", graphHash: "g".repeat(64),
    nodes, edges,
    folders: [
      { path: "", parent_path: null, depth: 0, file_count: 0, total_file_count: 9 },
      { path: "src/app", parent_path: "", depth: 1, file_count: 2, total_file_count: 3 },
      { path: "src/components", parent_path: "", depth: 1, file_count: 1, total_file_count: 1 },
      { path: "src/services", parent_path: "", depth: 1, file_count: 1, total_file_count: 1 },
      { path: "src/db", parent_path: "", depth: 1, file_count: 1, total_file_count: 1 },
    ],
    unresolved: [{ id: "u1", source_id: "src/components/Card.tsx", kind: "api_call_unmatched", expression_text: "/api/missing", reason: "No route", file: "src/components/Card.tsx", line: 9 }],
    cycles: [{ cycle_id: 1, size: 2, node_ids: ["src/services/userService.ts", "src/db/client.ts"], path: ["src/services/userService.ts", "src/db/client.ts", "src/services/userService.ts"], edge_ids: ["e9", "e10"], through_barrel: false, includes_dynamic: false }],
    symbols: [],
    schemaEntities: [{ id: "se-1", orm: "prisma", name: "User", kind: "model", source_path: "prisma/schema.prisma", start_line: 1 }],
    schemaFields: [{ entity_id: "se-1", name: "id", data_type: "String", is_pk: true, is_nullable: false, is_unique: true, is_list: false }],
    schemaRelations: [],
    ...overrides,
  };
}
