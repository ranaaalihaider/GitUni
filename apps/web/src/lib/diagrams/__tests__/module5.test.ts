import { checkDiagramAvailability, listAllDiagramAvailabilities } from "../availability";
import { generateDiagramDefinition } from "../generate";
import { assertExportSafe, ExportSecurityError, renderDiagramDot, renderDiagramMermaid, renderDiagramSvg } from "../exporters";
import { compileGitDiagramMermaid } from "../mermaid-dsl";
import { DiagramVerificationError, verifyDiagramDefinition } from "../verify";
import { makeNode, makeEdge, makeRichSnapshot } from "./snapshot";
import { applyDeterministicLayout } from "../scale-and-layout";

test("overview merges parallel links with source proof and displays reviews distinctly", () => {
  const pages = Array.from({ length: 65 }, (_, i) => makeNode(`app/p${i}/page.tsx`, { role: "page", layer: "presentation" }));
  const db = makeNode("db/store.ts", { layer: "data" });
  const headData = makeRichSnapshot({
    nodes: [...pages, db],
    edges: [
      makeEdge("imp", pages[0]!.id, db.id),
      makeEdge("use", pages[0]!.id, db.id, { type: "calls", is_violation: true, is_estimated: true, severity: "medium", violation_reason: "Check boundary" }),
    ],
  });
  const { definition } = generateDiagramDefinition({ diagramType: "layered_architecture", headData });
  expect(definition.edges).toHaveLength(1);
  expect(definition.edges[0]?.underlying_edge_ids).toEqual(["imp", "use"]);
  const code = compileGitDiagramMermaid(definition).code;
  expect(code).toContain("REVIEW");
  expect(code).not.toContain("VIOLATION");
  const fileView = generateDiagramDefinition({ diagramType: "layered_architecture", headData, options: { detailLevel: "file" } });
  const laidOut = applyDeterministicLayout(fileView.definition.nodes, fileView.definition.edges, "layered_bands");
  const lastPage = Math.max(...laidOut.filter(n => n.attrs.layer === "presentation").map(n => n.position.y));
  expect(laidOut.find(n => n.id === db.id)?.position.y).toBeGreaterThan(lastPage);
});

test("API flow retains UI and route stages above the file display limit", () => {
  const clients = Array.from({ length: 160 }, (_, i) =>
    makeNode(`apps/site/src/features/orders/Widget${i}.tsx`, { role: "component", layer: "presentation" }));
  const api = makeNode("apps/site/src/app/api/orders/route.ts", { role: "route_handler", layer: "api" });
  const headData = makeRichSnapshot({
    nodes: [...clients, api], edges: clients.map((n, i) => makeEdge(String(i), n.id, api.id, { type: "api_call" })),
  });
  const { definition } = generateDiagramDefinition({ diagramType: "api_data_flow", headData });
  expect(definition.nodes.find(n => n.source_ids.length === clients.length)?.group).toContain("Client UI");
  expect(definition.nodes.find(n => n.id === api.id)?.group).toContain("API Routes");
  expect(definition.edges[0]?.underlying_edge_ids).toHaveLength(160);
});

test("large architecture tiers include connections beyond the first 22 files", async () => {
  const engine = jest.requireActual<typeof import("../gitdiagram-engine")>("../gitdiagram-engine");
  const pages = Array.from({ length: 30 }, (_, i) => makeNode(`apps/site/src/app/p${i}/page.tsx`, { role: "page", layer: "presentation" }));
  const api = makeNode("apps/site/src/app/api/items/route.ts", { role: "route_handler", layer: "api" });
  const result = await engine.generateGitDiagramSystemArchitecture(makeRichSnapshot({
    nodes: [...pages, api], edges: [makeEdge("late", pages[29]!.id, api.id, { type: "api_call" })],
  }));
  expect(result.edgeEvidence.some(e => e.id === "late")).toBe(true);
  expect(result.mermaidCode).toContain("30 files");
});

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
    expect(() => assertExportSafe(`node [label="ghp_${"1234567890".repeat(3)}"]`)).toThrow(ExportSecurityError);
    expect(() => assertExportSafe(`sb_secret_${"ABCDEF".repeat(3)}`)).toThrow(ExportSecurityError);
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
