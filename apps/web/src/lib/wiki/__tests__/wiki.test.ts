import type { GraphEdgeRecord, GraphNodeRecord, RepoMetricsSummary } from "@gituni/contracts";
import type { DiagramSnapshotData } from "@/lib/diagrams/types";
import { synthesizeArchitectureWiki } from "../synthesize";
import { renderArchMapMarkdown } from "../markdown-export";

const SAMPLE_METRICS: RepoMetricsSummary = {
  totalLoc: 420, totalSloc: 360, avgCc: 2.4, maxCc: 7, avgCognitive: 1.8, avgMi: 68.5,
  commentRatio: 0.08, duplicationRatio: 0.01, anyCount: 0, tsStrict: true, filesOver300Loc: 0,
  cycleCount: 0, longestDependencyChain: 3, techDebtRatioEst: 1.2, techDebtRating: "A",
  folderCohesionAvg: 0.72, findingsBySeverity: { info: 0, low: 1, medium: 0, high: 0, critical: 0 },
};

function makeNode(id: string, layer: GraphNodeRecord["layer"], role: string): GraphNodeRecord {
  return {
    id, kind: "file", path: id, label: id.split("/").pop() ?? id, folder: id.slice(0, id.lastIndexOf("/")),
    loc: 80, function_count: 3, export_count: 2, import_count: 1, is_test: false, is_config: false,
    is_barrel: false, is_entry_point: role === "page" || role === "route_handler", directive: "none",
    execution_zone: role === "page" ? "client" : "server", role, layer, layer_confidence: 0.9,
    layer_reason: "test", layer_conflict_note: null, community_id: 0, features_raw: {}, features_norm: {},
    violation_count: 0, violation_score: 0, in_cycle: false, cycle_ids: [], is_hub: role === "service",
    is_god: false, is_dead: false, exports_db_client: false, server_only_markers: [], workspace_package: ".",
  };
}

describe("DeepWiki + ArchMap + Arkit Architecture Wiki Synthesizer", () => {
  it("synthesizes subsystems, entry points, layers, and safe ARCHITECTURE.md", () => {
    const nodes = [
      makeNode("src/app/page.tsx", "presentation", "page"),
      makeNode("src/app/api/links/route.ts", "api", "route_handler"),
      makeNode("src/services/linkService.ts", "logic", "service"),
    ];
    const edges: GraphEdgeRecord[] = [{
      id: "e1", source_id: "src/app/api/links/route.ts", target_id: "src/services/linkService.ts",
      type: "imports_runtime", weight: 1, is_type_only: false, is_dynamic: false, via_barrel: false,
      crosses_folder: true, crosses_feature: true, crosses_server_client: false, is_violation: false,
      violation_type: null, severity: null, violation_reason: null, is_estimated: false,
      evidence: [{ file: "src/app/api/links/route.ts", line: 1 }], meta: {},
    }];
    const data: DiagramSnapshotData = {
      repository: { id: "r1", full_name: "acme/dub", is_private: false },
      analysisSnapshotId: "s1", commitSha: "a".repeat(40), branch: "main", extractorVersion: "1.0.0",
      configHash: "cfg", tooSmall: false, graphSnapshotId: "g1", schemaVersion: "1.0.0", graphHash: "h".repeat(64),
      nodes, edges, folders: [], unresolved: [], cycles: [],
      symbols: [{ path: "src/services/linkService.ts", kind: "class", name: "LinkService", start_line: 1, end_line: 30, start_col: 0, exported: true, loc: 30, cc: 2, cognitive: 1, params: 0, statements: 4, max_nesting: 1, parent_symbol: null, extends_name: null, implements_names: [], members: [] }],
      schemaEntities: [{ id: "se1", orm: "prisma", name: "Link", kind: "model", source_path: "prisma/schema.prisma", start_line: 1 }],
      schemaFields: [{ entity_id: "se1", name: "id", data_type: "String", is_pk: true, is_nullable: false, is_unique: true, is_list: false }],
      schemaRelations: [],
    };

    const wiki = synthesizeArchitectureWiki({ data, metrics: SAMPLE_METRICS, findings: [] });
    expect(wiki.routerProfile).toContain("App Router");
    expect(wiki.entryPoints).toHaveLength(2);
    expect(wiki.subsystems.length).toBeGreaterThanOrEqual(2);
    expect(wiki.schemaEntityCount).toBe(1);
    expect(wiki.topClassesAndInterfaces[0]?.name).toBe("LinkService");

    const md = renderArchMapMarkdown(wiki);
    expect(md).toContain("# Architecture Map — acme/dub");
    expect(md).toContain("Architectural Layers & Directional Rules");
    expect(md).toContain("`Link` (prisma, 1 fields)");
  });
});
