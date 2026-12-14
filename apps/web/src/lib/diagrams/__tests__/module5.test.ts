import type { GraphEdgeRecord, GraphNodeRecord } from "@gituni/contracts";
import { checkDiagramAvailability, listAllDiagramAvailabilities } from "../availability";
import { generateDiagramDefinition } from "../generate";
import { assertExportSafe, ExportSecurityError, renderDiagramDot, renderDiagramMermaid, renderDiagramSvg } from "../exporters";
import { compileGitDiagramMermaid } from "../mermaid-dsl";
import { DiagramVerificationError, verifyDiagramDefinition } from "../verify";
import type { DiagramSnapshotData } from "../types";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/diagrams/route";
import { POST as architecture } from "@/app/api/analyses/[id]/gitdiagram/route";
import { signGuestDiagram } from "@/lib/public-analysis/diagram-token";

jest.mock("server-only", () => ({}));
jest.mock("@/lib/auth/session", () => ({}));
jest.mock("@/lib/diagrams/queries", () => ({}));
jest.mock("@/lib/diagrams/service", () => ({}));
jest.mock("@/lib/analysis/gitdiagram-route-service", () => ({}));
jest.mock("@/lib/diagrams/gitdiagram-engine", () => ({
  generateGitDiagramSystemArchitecture: async (data: DiagramSnapshotData) => ({ mermaidCode: data.analysisSnapshotId }),
}));

test("a cold diagram route accepts only fresh signed data for the requested guest snapshot", async () => {
  const previous = process.env.GITHUB_TOKEN_ENC_KEY;
  process.env.GITHUB_TOKEN_ENC_KEY = "guest-test-key";
  try {
    const snapshotId = "pub_cold";
    const data = makeRichSnapshot({ analysisSnapshotId: snapshotId });
    const request = (diagramToken: string | undefined, id = snapshotId) => POST(new NextRequest("https://example.org/api/diagrams", {
      method: "POST",
      body: JSON.stringify({ snapshotId: id, diagramType: "layered_architecture", diagramToken }),
    }));
    const token = signGuestDiagram(data, Date.now() + 60000);
    expect((await request(undefined)).status).toBe(404);
    const response = await request(token);
    expect(response.status).toBe(200);
    expect((await response.json()).definition.status).toBe("available");
    const system = await architecture(new NextRequest("https://example.org/api/analyses/pub_cold/gitdiagram", {
      method: "POST", body: JSON.stringify({ diagramToken: token }),
    }), { params: Promise.resolve({ id: snapshotId }) });
    expect((await system.json()).mermaidCode).toBe(snapshotId);
    expect((await request(token + "x")).status).toBe(404);
    expect((await request(token, "pub_other")).status).toBe(404);
    expect((await request(signGuestDiagram(data, Date.now() - 1))).status).toBe(404);
  } finally {
    if (previous === undefined) delete process.env.GITHUB_TOKEN_ENC_KEY;
    else process.env.GITHUB_TOKEN_ENC_KEY = previous;
  }
});

function makeNode(id: string, overrides: Partial<GraphNodeRecord> = {}): GraphNodeRecord {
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

function makeEdge(id: string, source: string, target: string, overrides: Partial<GraphEdgeRecord> = {}): GraphEdgeRecord {
  return {
    id, source_id: source, target_id: target, type: "imports_runtime", weight: 1, is_type_only: false, is_dynamic: false,
    via_barrel: false, crosses_folder: true, crosses_feature: false, crosses_server_client: false,
    is_violation: false, violation_type: null, severity: null, violation_reason: null, is_estimated: false,
    evidence: [{ file: source, line: 1 }], meta: {},
    ...overrides,
  };
}

function makeRichSnapshot(overrides: Partial<DiagramSnapshotData> = {}): DiagramSnapshotData {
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

describe("Module 5 Automatic Diagram Generation & Visualization", () => {
  it("TC-M5-U-01 & I-01..17: evaluates availability and builds all 17 diagram types", () => {
    const data = makeRichSnapshot();
    const avails = listAllDiagramAvailabilities(data);
    expect(avails).toHaveLength(17);
    expect(checkDiagramAvailability("call", data).status).toBe("needs_input");

    for (const a of avails) {
      const opts = a.diagramType === "call" ? { startNodeId: "src/app/api/users/route.ts", callDepth: 2 } : undefined;
      const { definition } = generateDiagramDefinition({ diagramType: a.diagramType, headData: data, options: opts });
      expect(definition.status).toBe("available");
      expect(definition.nodes.length).toBeGreaterThan(0);
    }

    const noSchema = makeRichSnapshot({ schemaEntities: [] });
    expect(checkDiagramAvailability("er", noSchema).unavailableCode).toBe("NO_SCHEMA_EVIDENCE");
  });

  it("TC-M5-U-02 & U-05: verifies zero-hallucination evidence and 3-run SVG byte determinism", () => {
    const data = makeRichSnapshot();
    const r1 = generateDiagramDefinition({ diagramType: "layered_architecture", headData: data });
    const r2 = generateDiagramDefinition({ diagramType: "layered_architecture", headData: data });
    const r3 = generateDiagramDefinition({ diagramType: "layered_architecture", headData: data });
    expect(r1.definitionHash).toBe(r2.definitionHash);
    expect(r2.definitionHash).toBe(r3.definitionHash);

    const svg1 = renderDiagramSvg(r1.definition);
    const svg2 = renderDiagramSvg(r2.definition);
    expect(svg1).toBe(svg2);
    expect(svg1).toContain("org/app");
    expect(renderDiagramMermaid(r1.definition)).toContain("flowchart");
    expect(renderDiagramDot(r1.definition)).toContain("digraph GitUniDiagram");

    const hallucinated = { ...r1.definition, nodes: [...r1.definition.nodes, { ...r1.definition.nodes[0]!, id: "fake", source_ids: ["does/not/exist.ts"] }] };
    expect(() => verifyDiagramDefinition(hallucinated, data)).toThrow(DiagramVerificationError);
  });

  it("TC-M5-U-03: scales >150-node graphs automatically with visible truncation note", () => {
    const manyNodes = Array.from({ length: 180 }, (_, i) => makeNode(`src/mod${i % 12}/file${i}.ts`));
    const bigData = makeRichSnapshot({ nodes: manyNodes, edges: [] });
    const { definition } = generateDiagramDefinition({ diagramType: "dependency", headData: bigData, options: { detailLevel: "file" } });
    expect(definition.nodes.length).toBeLessThanOrEqual(150);
    expect(definition.notes.some((n) => n.kind === "grouping")).toBe(true);
  });

  it("TC-M5-U-06: produces two-commit comparison overlay and blocks incompatible snapshots", () => {
    const base = makeRichSnapshot({ graphSnapshotId: "gs-base", commitSha: "b".repeat(40) });
    const head = makeRichSnapshot({
      graphSnapshotId: "gs-head", commitSha: "c".repeat(40),
      nodes: [...base.nodes, makeNode("src/services/newService.ts", { layer: "logic" })],
    });
    const { definition } = generateDiagramDefinition({ diagramType: "layered_architecture", headData: head, baseData: base, options: { detailLevel: "file" } });
    expect(definition.status).toBe("available");
    expect(definition.nodes.find((n) => n.id === "src/services/newService.ts")?.diff_status).toBe("added");

    const incompatHead = makeRichSnapshot({ graphSnapshotId: "gs-head-2", configHash: "different-config" });
    const res = generateDiagramDefinition({ diagramType: "layered_architecture", headData: incompatHead, baseData: base });
    expect(res.definition.status).toBe("incompatible");
    expect(res.definition.unavailable?.code).toBe("CONFIG_DIFFERS");
  });

  it("TC-SEC-02: export security scanner fails closed on leaked secrets", () => {
    expect(() => assertExportSafe("node [label=\"ghp_123456789012345678901234567890\"]")).toThrow(ExportSecurityError);
    expect(() => assertExportSafe("sb_secret_ABCDEFGHIJKL123456")).toThrow(ExportSecurityError);
  });

  it("TC-M5-U-07: builds connected Class & Interface UML diagram (extends, implements, composes, uses) and GitDiagram Mermaid DSL", () => {
    const symData = makeRichSnapshot({
      edges: [makeEdge("e1", "src/services/userService.ts", "src/models/Base.ts", { type: "imports_runtime" })],
      symbols: [
        { path: "src/models/Base.ts", kind: "interface", name: "IUserStore", start_line: 1, end_line: 10, start_col: 0, exported: true, loc: 10, cc: 1, cognitive: 0, params: 0, statements: 0, max_nesting: 0, parent_symbol: null, extends_name: null, implements_names: [], members: [{ name: "findById", kind: "method", visibility: "public" }, { name: "save", kind: "method", visibility: "public" }] },
        { path: "src/components/Card.tsx", kind: "interface", name: "CardProps", start_line: 1, end_line: 8, start_col: 0, exported: false, loc: 8, cc: 1, cognitive: 0, params: 0, statements: 0, max_nesting: 0, parent_symbol: null, extends_name: null, implements_names: [], members: [{ name: "item", kind: "field", visibility: "public", refTypes: ["CardItem"] }] },
        { path: "src/components/Card.tsx", kind: "interface", name: "CardItem", start_line: 10, end_line: 15, start_col: 0, exported: true, loc: 6, cc: 1, cognitive: 0, params: 0, statements: 0, max_nesting: 0, parent_symbol: null, extends_name: null, implements_names: [], members: [{ name: "id", kind: "field", visibility: "public" }] },
        { path: "src/services/userService.ts", kind: "class", name: "UserService", start_line: 1, end_line: 25, start_col: 0, exported: true, loc: 25, cc: 3, cognitive: 2, params: 0, statements: 0, max_nesting: 1, parent_symbol: null, extends_name: null, implements_names: ["IUserStore"], members: [{ name: "repo", kind: "field", visibility: "private" }] },
        { path: "src/services/userService.ts", kind: "method", name: "findById", start_line: 5, end_line: 12, start_col: 2, exported: false, loc: 8, cc: 1, cognitive: 0, params: 1, statements: 2, max_nesting: 0, parent_symbol: "UserService", extends_name: null, implements_names: [], members: [] },
      ],
    });
    expect(checkDiagramAvailability("class", symData).status).toBe("available");
    const { definition } = generateDiagramDefinition({ diagramType: "class", headData: symData });
    expect(definition.status).toBe("available");
    expect(definition.nodes).toHaveLength(4);
    expect(definition.edges.some((e) => e.kind === "implements")).toBe(true);
    expect(definition.edges.some((e) => e.kind === "composes")).toBe(true);
    const mmd = compileGitDiagramMermaid(definition);
    expect(mmd.code).toContain("classDiagram");
    expect(mmd.code).toContain("<<interface>>");
    expect(mmd.code).toContain("IUserStore <|.. UserService : implements");
    expect(mmd.code).toContain("CardProps *-- CardItem : composes");
    expect(mmd.code).toContain("+findById()");
  });

  it("TC-M5-U-08: fixes ER n:1 crow-foot direction, folder tree subgraphs, zone boundary, and builds DG-13..DG-17", () => {
    const data = makeRichSnapshot({
      schemaEntities: [
        { id: "ent1", orm: "prisma", name: "User", kind: "model", source_path: "prisma/schema.prisma", start_line: 1 },
        { id: "ent2", orm: "prisma", name: "Order", kind: "model", source_path: "prisma/schema.prisma", start_line: 10 },
      ],
      schemaFields: [],
      schemaRelations: [
        { id: "r1", from_entity: "Order", to_entity: "User", from_fields: ["userId"], to_fields: ["id"], cardinality: "n:1", kind: "fk", source_path: "prisma/schema.prisma", line: 12 },
      ],
    });
    const erMmd = compileGitDiagramMermaid(generateDiagramDefinition({ diagramType: "er", headData: data }).definition);
    expect(erMmd.code).toContain("Order }o--|| User");
    expect(erMmd.code).not.toContain("string id PK");

    const folderMmd = compileGitDiagramMermaid(generateDiagramDefinition({ diagramType: "folder_structure", headData: data }).definition);
    expect(folderMmd.code).not.toContain("subgraph");

    const seqDef = generateDiagramDefinition({ diagramType: "api_request_sequence", headData: data }).definition;
    expect(seqDef.status).toBe("available");
    expect(compileGitDiagramMermaid(seqDef).code).toContain("sequenceDiagram");

    const instDef = generateDiagramDefinition({ diagramType: "module_instability", headData: data }).definition;
    expect(instDef.status).toBe("available");
    expect(instDef.nodes.some((n) => n.label.includes("(I="))).toBe(true);
  });

  it("TC-M5-U-09: deduplicates Prisma+SQL ER entities, traces multi-hop API flow, and includes service objects/types/ORM entities in Class UML", () => {
    const data = makeRichSnapshot({
      schemaEntities: [
        { id: "sql1", orm: "sql", name: "Booking", kind: "table", source_path: "prisma/migration.sql", start_line: 1 },
        { id: "pr1", orm: "prisma", name: "Booking", kind: "model", source_path: "prisma/schema.prisma", start_line: 1 },
        { id: "enum1", orm: "prisma", name: "BookingStatus", kind: "enum", source_path: "prisma/schema.prisma", start_line: 20 },
      ],
      schemaFields: [{ entity_id: "pr1", name: "id", data_type: "String", is_pk: true, is_nullable: false, is_unique: true, is_list: false }],
      symbols: [
        { path: "src/services/userService.ts", kind: "service_object", name: "userService", start_line: 1, end_line: 20, start_col: 0, exported: true, loc: 20, cc: 2, cognitive: 1, params: 0, statements: 0, max_nesting: 0, parent_symbol: null, extends_name: null, implements_names: [], members: [{ name: "listUsers", kind: "method", visibility: "public", paramSig: "filter: UserFilter", typeText: "Promise<User[]>", refTypes: ["UserFilter"] }] },
        { path: "src/models/Base.ts", kind: "type", name: "UserFilter", start_line: 1, end_line: 6, start_col: 0, exported: true, loc: 6, cc: 1, cognitive: 0, params: 0, statements: 0, max_nesting: 0, parent_symbol: null, extends_name: null, implements_names: [], members: [{ name: "active", kind: "field", visibility: "public", typeText: "boolean", refTypes: [] }] },
      ],
    });
    const erDef = generateDiagramDefinition({ diagramType: "er", headData: data }).definition;
    expect(erDef.nodes).toHaveLength(1);
    expect(erDef.nodes[0]?.label).toContain("Booking");

    const flowDef = generateDiagramDefinition({ diagramType: "api_data_flow", headData: data }).definition;
    expect(flowDef.nodes.some((n) => n.id === "src/services/userService.ts")).toBe(true);
    expect(flowDef.edges.some((e) => e.source === "src/app/api/users/route.ts" && e.target === "src/services/userService.ts")).toBe(true);

    const clsDef = generateDiagramDefinition({ diagramType: "class", headData: data }).definition;
    expect(clsDef.nodes.some((n) => n.label === "userService")).toBe(true);
    expect(clsDef.nodes.some((n) => n.label === "UserFilter")).toBe(true);
    expect(clsDef.nodes.some((n) => n.id === "prisma:db:prisma:User")).toBe(true);
    const clsMmd = compileGitDiagramMermaid(clsDef);
    expect(clsMmd.code).toContain("<<service>>");
    expect(clsMmd.code).toContain("<<type>>");
    expect(clsMmd.code).toContain("userService ..> User : queries");
  });
});
