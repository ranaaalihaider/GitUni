import type { DiagramType } from "@gituni/contracts";
import { ALL_DIAGRAM_TYPES, type DiagramSnapshotData, type NormalizedDiagramOptions } from "./types";

export interface DiagramAvailability {
  readonly diagramType: DiagramType;
  readonly status: "available" | "unavailable" | "needs_input";
  readonly unavailableCode: string | null;
  readonly unavailableReason: string | null;
}

function hasClassOrInterfaceEvidence(data: DiagramSnapshotData): boolean {
  if (data.edges.some((e) => e.type === "extends" || e.type === "implements")) return true;
  const nonTestPaths = new Set(data.nodes.filter((n) => n.kind === "file" && !n.is_test && !n.is_config).map((n) => n.id));
  const richKinds = new Set(["class", "interface", "enum", "service_object", "repository_object"]);
  return data.symbols.some(
    (s) => nonTestPaths.has(s.path) && (richKinds.has(s.kind) || (s.kind === "type" && s.exported))
  );
}

function checkModuleStructure(data: DiagramSnapshotData): boolean {
  const fileNodes = data.nodes.filter((n) => n.kind === "file" && !n.is_test && !n.is_config);
  const bucketOf = (folder: string) => folder.split("/").slice(0, 2).join("/") || ".";
  const buckets = new Set(fileNodes.map((n) => bucketOf(n.folder)));
  if (buckets.size < 2) return false;
  const folderMap = new Map(fileNodes.map((n) => [n.id, bucketOf(n.folder)]));
  return data.edges.some((e) => {
    const a = folderMap.get(e.source_id);
    const b = folderMap.get(e.target_id);
    return Boolean(a && b && a !== b && !e.meta.factual_barrel_hop);
  });
}

function unavailable(diagramType: DiagramType, code: string, reason: string): DiagramAvailability {
  return { diagramType, status: "unavailable", unavailableCode: code, unavailableReason: reason };
}

function available(diagramType: DiagramType): DiagramAvailability {
  return { diagramType, status: "available", unavailableCode: null, unavailableReason: null };
}

function checkTypePredicate(
  diagramType: DiagramType,
  data: DiagramSnapshotData,
  files: DiagramSnapshotData["nodes"]
): { readonly ok: boolean; readonly code: string; readonly reason: string } | null {
  const checks: Partial<Record<DiagramType, { readonly ok: boolean; readonly code: string; readonly reason: string }>> = {
    component_module: { ok: checkModuleStructure(data), code: "NO_MODULE_STRUCTURE", reason: "Fewer than 2 modules or no dependencies between modules." },
    component_composition: { ok: data.edges.some((e) => e.type === "renders"), code: "NO_COMPONENT_COMPOSITION", reason: "No JSX render relationships between files." },
    route_structure: { ok: files.some((n) => n.role === "page" || n.role === "route_handler"), code: "NO_ROUTER_STRUCTURE", reason: "No Next.js app/ or pages/ routes found." },
    class: { ok: hasClassOrInterfaceEvidence(data), code: "NO_CLASS_OR_INTERFACE_SYMBOLS", reason: "No TypeScript classes, interfaces, enums, or exported type contracts found in this snapshot." },
    er: { ok: data.schemaEntities.length > 0, code: "NO_SCHEMA_EVIDENCE", reason: "No database schema found (Prisma, Drizzle, SQL, TypeORM, Sequelize, or Mongoose)." },
    layered_architecture: { ok: files.some((n) => n.layer !== "unknown"), code: "LAYERS_UNASSIGNED", reason: "No file could be assigned to an architectural layer." },
    server_client_boundary: { ok: files.some((n) => n.execution_zone === "client" || n.execution_zone === "server"), code: "NO_SERVER_CLIENT_EVIDENCE", reason: "No 'use client'/'use server' directives or App Router server/client files found." },
    api_data_flow: { ok: data.edges.some((e) => e.type === "api_call" || e.type === "server_action_call" || e.type === "db_access"), code: "NO_FLOW_EDGES", reason: "No resolved API calls, server actions, or database access edges found." },
    api_request_sequence: { ok: data.edges.some((e) => e.type === "api_call" || e.type === "server_action_call" || e.type === "db_access"), code: "NO_SEQUENCE_EDGES", reason: "No resolved API calls, server actions, or database access edges found for sequence trace." },
    external_packages: { ok: data.edges.some((e) => e.type === "external_use"), code: "NO_EXTERNAL_PACKAGES", reason: "No third-party npm package dependencies were resolved." },
    state_hook_flow: { ok: data.edges.some((e) => e.type === "context_use" || e.type === "uses_hook") || files.some((n) => n.layer === "state"), code: "NO_STATE_HOOK_FLOW", reason: "No React Context, store, or custom hook usage edges found." },
    type_contracts: { ok: data.edges.some((e) => e.type === "imports_type" || e.is_type_only), code: "NO_TYPE_CONTRACTS", reason: "No TypeScript type-only import contracts found." },
    module_instability: { ok: checkModuleStructure(data), code: "NO_MODULE_COUPLING", reason: "Fewer than 2 coupled modules found for instability analysis." },
  };
  return checks[diagramType] ?? null;
}

export function checkDiagramAvailability(
  diagramType: DiagramType,
  data: DiagramSnapshotData,
  opts?: NormalizedDiagramOptions
): DiagramAvailability {
  if (diagramType === "call") {
    if (!data.edges.some((e) => e.type === "calls")) return unavailable(diagramType, "NO_CALL_EDGES", "No cross-file function call edges were statically resolved.");
    return opts?.startNodeId ? available(diagramType) : { diagramType, status: "needs_input", unavailableCode: null, unavailableReason: "Select a starting file to generate a scoped call diagram." };
  }
  const files = data.nodes.filter((n) => n.kind === "file" && !n.is_test && !n.is_config);
  const check = checkTypePredicate(diagramType, data, files);
  if (!check || check.ok) return available(diagramType);
  return unavailable(diagramType, check.code, check.reason);
}

export function listAllDiagramAvailabilities(data: DiagramSnapshotData): readonly DiagramAvailability[] {
  return ALL_DIAGRAM_TYPES.map((t) => checkDiagramAvailability(t, data));
}
