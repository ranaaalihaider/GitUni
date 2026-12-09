import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { analyzeLocalDirectory } from "../analysis/run-static-analysis.ts";

const REPO_ROOT = path.resolve(process.cwd(), "fixtures").includes("services")
  ? path.resolve(process.cwd(), "../../fixtures")
  : path.resolve(process.cwd(), "fixtures");

describe("Module 3 Static Analysis Pipeline", () => {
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
