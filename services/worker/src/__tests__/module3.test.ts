import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import { computeLocMetrics, computeMaintainabilityIndex } from "../metrics/loc-and-halstead.ts";
import { computeImportGraphMetrics } from "../metrics/graph-metrics.ts";
import { matchApiUrlToRoutes } from "../graph/routes-and-folders.ts";
import path from "node:path";
import { describe, it } from "node:test";
import { analyzeLocalDirectory } from "../analysis/run-static-analysis.ts";

const REPO_ROOT = path.resolve(process.cwd(), "fixtures").includes("services")
  ? path.resolve(process.cwd(), "../../fixtures")
  : path.resolve(process.cwd(), "fixtures");

describe("Module 3 Static Analysis Pipeline", () => {
  it("resolves monorepo aliases, scopes fixtures and counts nested functions once", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "gituni-scope-"));
    function add(name: string, text: string) {
      const dest = path.join(root, name);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, text);
    }
    try {
      add("tsconfig.base.json", JSON.stringify({ compilerOptions: { strict: true } }));
      add("apps/site/tsconfig.json", JSON.stringify({
        extends: "../../tsconfig.base.json", compilerOptions: { paths: { "@/*": ["./src/*"] } },
      }));
      add("apps/site/package.json", JSON.stringify({ scripts: { start: "node --experimental-strip-types src/start.ts" } }));
      add("apps/site/src/start.ts", "import { run } from '@/run.js'; run();");
      add("apps/site/src/run.ts", "export function run() { return [1].map(x => x ? 1 : 0); }");
      add("apps/site/src/app/api/email/test/route.ts", "export function POST() { return 1; }");
      add("apps/site/src/browser.ts", "import {createBrowserClient} from '@supabase/ssr'; export function browser(){return createBrowserClient('url','key')}");
      add("apps/site/src/view.ts", "'use client'; import {browser} from './browser'; browser();");
      add("apps/site/src/query.ts", "'use client'; import {browser} from './browser'; browser().from('items');");
      add("fixtures/bad/tsconfig.json", "{}");
      add("fixtures/bad/input.ts", "export const broken = ;");
      const out = analyzeLocalDirectory(root);
      const graph = out.dependencyGraph;
      assert.equal(out.repoMetrics.tsStrict, true);
      assert.equal(out.parseFailureCount, 0);
      assert.ok(!graph.nodes.some(n => n.path.startsWith("fixtures/")));
      assert.equal(graph.nodes.find(n => n.path.endsWith("/run.ts"))?.is_dead, false);
      assert.equal(graph.nodes.find(n => n.path.endsWith("/start.ts"))?.is_entry_point, true);
      assert.equal(graph.nodes.find(n => n.path.endsWith("/route.ts"))?.is_test, false);
      assert.equal(out.fileMetrics.find(f => f.path.endsWith("/run.ts"))?.cc_sum, 3);
      assert.equal(out.repoMetrics.avgCognitive, 0.25);
      assert.ok(!graph.edges.some(e => e.source_id.endsWith("/view.ts") && e.is_violation));
      assert.ok(graph.edges.some(e => e.source_id.endsWith("/query.ts") && e.violation_type === "CLIENT_BAAS_ACCESS"));
      assert.equal(graph.repoVector.violation_total, graph.edges.filter(e => e.is_violation).length);
      assert.equal(graph.repoVector.density, 0.1);
      add("apps/site/src/model/types.ts", "export interface Item {} export abstract class Base {} export class Impl {}");
      add("apps/site/src/run.ts", "import type {Item} from './model/types'; export function run(x: Item) {return x}");
      const model = analyzeLocalDirectory(root).folderDesignMetrics.find(f => f.folder === "apps/site/src/model");
      assert.deepEqual(model, { folder: "apps/site/src/model", abstractness: 0.6667, instability: 0, distanceFromMainSequence: 0.3333 });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("uses static route precedence and distinguishes optional catch-all segments", () => {
    const routes = ["/api/users/[id]", "/api/users/me", "/api/users/[...rest]"].map(pattern =>
      ({ pattern, filePath: pattern, segments: pattern.split("/").slice(1) }));
    assert.deepEqual(matchApiUrlToRoutes("/api/users/me?q=a", routes), [routes[1]]);
    assert.deepEqual(matchApiUrlToRoutes("/api/users/42", routes), [routes[0]]);
    assert.deepEqual(matchApiUrlToRoutes("/api/users", routes), []);
    assert.equal(matchApiUrlToRoutes("/api/users", [{ filePath: "a", pattern: "a", segments: ["api","users","[[...rest]]"] }]).length, 1);
  });

  it("measures the longest chain on the condensed DAG and ignores type-only imports", () => {
    const graph = computeImportGraphMetrics({
      nodes: ["a", "b", "c", "d"], entryPoints: ["a"], folderByFile: new Map(),
      edges: ["ab", "bc", "cb", "cd", "da"].map(pair => ({
        source: pair[0]!, target: pair[1]!, line: 1, isDynamic: false, isTypeOnly: pair === "da",
      })),
    });
    assert.deepEqual(graph.cycles, [["b", "c"]]);
    assert.equal(graph.longestChain, 2);
  });

  it("counts physical lines and checks normalized maintainability against a reference value", () => {
    const loc = computeLocMetrics("/* note */ const a = 1;\n// comment\n\n");
    assert.deepEqual([loc.loc, loc.sloc, loc.commentLines, loc.blankLines], [3, 1, 1, 1]);
    assert.equal(computeMaintainabilityIndex(Math.E, 10, 1), 95.61);
    assert.equal(computeMaintainabilityIndex(1e6, 300, 10000), 0);
  });
  it("TC-M3-U-01/02: discovers layered Next.js repo, aliases, routers, tests, and inferred type-only imports", () => {
    const out = analyzeLocalDirectory(path.join(REPO_ROOT, "f01-clean-layered"));
    assert.equal(out.discovery.tooSmall, false);
    assert.equal(out.discovery.workspaceInfo.appRouterPresent, true);
    assert.equal(out.discovery.workspaceInfo.pagesRouterPresent, true);
    assert.equal(out.discovery.workspaceInfo.tsStrict, true);

    const userService = out.fileMetrics.find((f) => f.path === "src/services/userService.ts");
    assert.ok(userService);
    assert.equal(userService.has_matching_test, true);
    assert.equal(userService.fan_out, 2);

    // `import { User } from "@/types/user"` has no `type` keyword, so ts-morph must infer isTypeOnly === true!
    const typeEdge = out.resolvedEdges.find((e) => e.source === "src/services/userService.ts" && e.target === "src/types/user.ts");
    assert.ok(typeEdge);
    assert.equal(typeEdge.isTypeOnly, true);

    const card = out.fileMetrics.find((f) => f.path === "src/components/UserCard.tsx");
    assert.ok(card);
    assert.equal(card.directive, "use client");
    assert.deepEqual(card.hooks_used, ["useState"]);
    assert.equal(card.props_count_max, 2);
  });

  it("TC-M3-U-08: detects runtime cycles while ignoring type-only cycles via Tarjan SCC", () => {
    const out = analyzeLocalDirectory(path.join(REPO_ROOT, "f03-cycles"));
    assert.equal(out.repoMetrics.cycleCount, 1);
    const cycleFindings = out.findings.filter((f) => f.rule_id === "SM-CYCLE");
    assert.equal(cycleFindings.length, 1);
    assert.deepEqual(cycleFindings[0]?.evidence.cycle, ["src/a.ts", "src/b.ts"]);
  });

  it("TC-M3-U-09: extracts schemas from Prisma, SQL, Drizzle, TypeORM, Sequelize, and Mongoose", () => {
    const out = analyzeLocalDirectory(path.join(REPO_ROOT, "f05-schemas"));
    const orms = new Set(out.schema.entities.map((e) => e.orm));
    for (const expected of ["prisma", "sql", "drizzle", "typeorm", "sequelize", "mongoose"] as const) {
      assert.equal(orms.has(expected), true, `Missing extracted ORM schema: ${expected}`);
    }
    assert.ok(out.schema.relations.length >= 3);
  });

  it("TC-M3-I-01: excludes node_modules/.d.ts/minified/@generated and isolates broken files", () => {
    const out = analyzeLocalDirectory(path.join(REPO_ROOT, "f15-exclusions"));
    const paths = out.fileMetrics.map((f) => f.path);
    assert.equal(paths.includes("node_modules/pkg/index.ts"), false);
    assert.equal(paths.includes("src/types.d.ts"), false);
    assert.equal(paths.includes("src/vendor.min.js"), false);
    assert.equal(paths.includes("src/gen.ts"), false);
    assert.equal(out.parseFailureCount, 1);
    assert.equal(out.fileMetrics.find((f) => f.path === "src/broken.ts")?.parse_status, "skipped");
    assert.equal(out.fileMetrics.find((f) => f.path === "src/valid1.ts")?.parse_status, "ok");
  });

  it("TC-M3-U-03..07: computes CC, Cognitive, LCOM4, duplication, TS hygiene, unused imports, and deterministic output", () => {
    const run1 = analyzeLocalDirectory(path.join(REPO_ROOT, "f17-smells"));
    const run2 = analyzeLocalDirectory(path.join(REPO_ROOT, "f17-smells"));
    assert.deepEqual(run1.repoMetrics, run2.repoMetrics);
    assert.deepEqual(run1.findings, run2.findings);

    const complex = run1.fileMetrics.find((f) => f.path === "src/complex.ts");
    assert.ok(complex);
    assert.ok(complex.cc_max >= 10);
    assert.ok(complex.cognitive_max >= 15);
    assert.equal(complex.max_nesting, 5);
    assert.equal(complex.lcom4_max, 2);
    assert.equal(complex.any_count, 1);
    assert.equal(complex.ts_ignore_count, 1);
    assert.equal(complex.non_null_count, 1);

    const rules = new Set(run1.findings.map((f) => f.rule_id));
    for (const r of ["SM-CC", "SM-COG", "SM-NEST", "SM-PARAMS", "SM-TS-ANY", "SM-TS-IGNORE", "SM-TS-STRICT", "SM-UNUSED-IMPORT", "SM-DUP-REPO"]) {
      assert.equal(rules.has(r), true, `Expected smell rule ${r}`);
    }
    assert.ok(run1.repoMetrics.duplicationRatio > 0.03);
  });
});
