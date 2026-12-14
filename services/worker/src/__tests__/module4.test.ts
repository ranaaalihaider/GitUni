import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { describe, it } from "node:test";
import { analyzeLocalDirectory } from "../analysis/run-static-analysis.ts";
import { NODE_FEATURE_NAMES } from "../graph/features-89.ts";
import { REPO_VECTOR_NAMES } from "../graph/repo-vector-and-findings.ts";
import { GraphIntegrityError, validateGraphIntegrity } from "../graph/validate-and-export.ts";
import { computeGraphDiff } from "../graph/diff-graphs.ts";
import { runHeadlessBatch } from "../cli/analyze-batch.ts";

const FIXTURES = path.resolve(process.cwd(), "fixtures").includes("services")
  ? path.resolve(process.cwd(), "../../fixtures")
  : path.resolve(process.cwd(), "fixtures");

function sampleProject(files: Record<string, string>, check: (root: string) => void) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gituni-architecture-"));
  try {
    for (const [name, text] of Object.entries(files)) {
      const dest = path.join(root, name);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, text);
    }
    check(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function analyzeWithPolicy(root: string, architecture: object) {
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ gituni: { architecture } }));
  return analyzeLocalDirectory(root);
}

describe("Module 4 Dependency Graph Construction", () => {
  it("recognizes server reads, action bindings and forbidden client imports without double counting", () => {
    sampleProject({
      "app/page.tsx": "import {db} from '../db'; export default function Page(){return <p>{db()}</p>}",
      "db.ts": "import 'server-only'; import {Pool} from 'pg'; export function db(){return new Pool()}",
      "actions.ts": "'use server'; import {db} from './db'; export async function save(){return db()}",
      "form.tsx": "'use client'; import {save} from './actions'; export function Form(){return <form action={save.bind(null, 1)}/>}",
      "button.tsx": "'use client'; import {save} from './actions'; export function Button(){return <button formAction={save}/>}",
      "bad.tsx": "'use client'; import {db} from './db'; export function Bad(){return <p>{db()}</p>}",
    }, root => {
      const a = analyzeLocalDirectory(root);
      const hits = a.findings.filter(f => f.rule_id.startsWith("AR-VIOL-"));
      assert.equal(hits.length, 1);
      assert.equal(hits[0]?.rule_id, "AR-VIOL-CLIENT_SERVER_ONLY");
      assert.equal(hits[0]?.estimated, false);
      const evidence = hits[0]?.evidence.edges;
      assert.ok(Array.isArray(evidence) && evidence.length === 2);
      assert.equal(a.dependencyGraph.repoVector.violation_total, 1);
      assert.ok(a.dependencyGraph.edges.some(e => e.type === "server_action_call" && e.meta.bound));
      assert.ok(a.dependencyGraph.edges.some(e => e.type === "server_action_call" && e.meta.form));
      const strict = analyzeWithPolicy(root, { serverComponentData: "forbid" });
      assert.notEqual(strict.configHash, a.configHash);
      assert.ok(strict.findings.some(f => f.rule_id === "AR-VIOL-PRES_TO_DATA" && !f.estimated));
      const review = analyzeWithPolicy(root, { serverComponentData: "review" });
      assert.ok(review.findings.some(f => f.rule_id === "AR-VIOL-PRES_TO_DATA" && f.estimated));
    });
  });

  it("keeps inferred composition narrow and honors strict, public path and invalid policy settings", () => {
    sampleProject({
      "features/hub/Home.tsx": "import {A} from '../a/A'; import {B} from '../b/B'; export function Home(){return <><A/><B/></>}",
      "features/hub/util.ts": "import {read} from '../a/private'; export function lookup(){return read()}",
      "features/a/A.tsx": "export function A(){return <i/>}",
      "features/b/B.tsx": "export function B(){return <i/>}",
      "features/a/private.ts": "export function read(){return 1}",
    }, root => {
      const hits = (policy: object) => analyzeWithPolicy(root, policy).findings.filter(f => f.rule_id === "AR-VIOL-FEATURE_INTERNALS");
      assert.deepEqual(hits({}).map(f => [f.path, f.estimated]), [["features/hub/util.ts", true]]);
      assert.equal(hits({ featureBoundaries: "strict" }).length, 3);
      assert.equal(hits({ featurePublicPaths: ["features/a/private.ts"] }).length, 0);
      assert.equal(hits({ compositionRoots: ["features/hub/"] }).length, 0);
      assert.ok(analyzeWithPolicy(root, { compositionRoots: ["../"] }).findings.some(f => f.rule_id === "AR-CONFIG"));
      assert.equal(hits({}).length, 1);
    });
  });

  it("distinguishes a process-local pool from a database client exported by a library", () => {
    sampleProject({
      "bootstrap.ts": "import {Pool} from 'pg'; import {run} from './services/run'; const pool=new Pool(); export function start(){run(pool)}",
      "services/run.ts": "export function run(pool: unknown){return pool}",
      "lib.ts": "import {Pool} from 'pg'; const pool = new Pool(); export {pool};",
    }, root => {
      const g = analyzeWithPolicy(root, { entryPoints: ["bootstrap.ts"] }).dependencyGraph;
      const entry = g.nodes.find(n => n.id === "bootstrap.ts");
      assert.equal(entry?.layer, "logic");
      assert.equal(entry?.exports_db_client, false);
      assert.equal(entry?.is_entry_point, true);
      assert.equal(g.nodes.find(n => n.id === "lib.ts")?.exports_db_client, true);
      assert.equal(g.repoVector.violation_total, 0);
    });
  });
  it("TC-M4-U-01/02/07: resolves barrels (via_barrel + factual hop) and flags AR-BARREL-CYCLE", () => {
    const out = analyzeLocalDirectory(path.join(FIXTURES, "f13-barrels"));
    const g = out.dependencyGraph;
    const effective = g.edges.find((e) => e.source_id === "src/app/page.tsx" && e.target_id === "src/lib/math.ts" && e.via_barrel);
    assert.ok(effective, "Expected effective via_barrel edge to defining file src/lib/math.ts");
    const factual = g.edges.find((e) => e.source_id === "src/app/page.tsx" && e.target_id === "src/lib/index.ts" && e.meta.factual_barrel_hop === true);
    assert.ok(factual, "Expected factual_barrel_hop edge to barrel file");

    assert.ok(g.cycles.some((c) => c.through_barrel), "Expected barrel cycle in graph_cycles");
    assert.ok(g.findings.some((f) => f.rule_id === "AR-BARREL-CYCLE"), "Expected AR-BARREL-CYCLE finding");
  });

  it("TC-M4-U-02..07: extracts all edge types, unresolved items, layers, violations, 89 node features, and 55 repo vector", () => {
    const out = analyzeLocalDirectory(path.join(FIXTURES, "f18-relationships"));
    const g = out.dependencyGraph;
    const edgeTypes = new Set(g.edges.map((e) => e.type));
    for (const expected of ["imports_runtime", "renders", "uses_hook", "context_use", "api_call", "server_action_call", "db_access", "extends", "implements", "route_wraps", "external_use"] as const) {
      assert.equal(edgeTypes.has(expected), true, `Missing edge type: ${expected}`);
    }
    const unresKinds = new Set(g.unresolved.map((u) => u.kind));
    assert.equal(unresKinds.has("api_call_unmatched"), true, "Expected api_call_unmatched in unresolved");
    assert.equal(unresKinds.has("dynamic_import_nonliteral"), true, "Expected dynamic_import_nonliteral in unresolved");

    const violTypes = new Set(g.edges.filter((e) => e.is_violation).map((e) => e.violation_type));
    assert.equal(violTypes.has("CLIENT_DB_ACCESS"), true, "Expected CLIENT_DB_ACCESS violation");
    assert.equal(violTypes.has("FEATURE_INTERNALS"), true, "Expected FEATURE_INTERNALS violation");
    assert.equal(g.findings.some((f) => f.rule_id === "AR-VIOL-MIXED_HANDLER"), true, "Expected MIXED_HANDLER finding");

    const orphan = g.nodes.find((n) => n.id === "src/utils/orphan.ts");
    const page = g.nodes.find((n) => n.id === "src/app/page.tsx");
    assert.equal(orphan?.is_dead, true, "Orphan util must be flagged dead candidate");
    assert.equal(page?.is_dead, false, "Next.js page entry point must never be dead");

    assert.equal(NODE_FEATURE_NAMES.length, 89, "Exact 89 node features");
    assert.equal(REPO_VECTOR_NAMES.length, 55, "Exact 55 repo vector features");
    assert.equal(Object.keys(g.repoVector).length, 55);
  });

  it("TC-M4-I-12/14: guarantees 3-run graph_hash determinism, GNN gzip export layout, and integrity rejection", () => {
    const r1 = analyzeLocalDirectory(path.join(FIXTURES, "f18-relationships")).dependencyGraph;
    const r2 = analyzeLocalDirectory(path.join(FIXTURES, "f18-relationships")).dependencyGraph;
    const r3 = analyzeLocalDirectory(path.join(FIXTURES, "f18-relationships")).dependencyGraph;
    assert.equal(r1.graphHash, r2.graphHash);
    assert.equal(r2.graphHash, r3.graphHash);
    assert.equal(r1.gnnExportSha256, r2.gnnExportSha256);

    const parsedGnn = JSON.parse(zlib.gunzipSync(r1.gnnExportGzip).toString("utf8")) as {
      node_ids: string[]; feature_names: string[]; x_raw: number[][]; x_norm: number[][]; repo_vector: number[];
    };
    assert.equal(parsedGnn.feature_names.length, 89);
    assert.equal(parsedGnn.x_norm.length, parsedGnn.node_ids.length);
    assert.equal(parsedGnn.x_norm[0]?.length, 89);
    assert.equal(parsedGnn.repo_vector.length, 55);

    assert.throws(
      () => validateGraphIntegrity({ nodes: r1.nodes, edges: [...r1.edges, { ...r1.edges[0]!, id: "bad", target_id: "does/not/exist.ts" }], repoVector: r1.repoVector }),
      GraphIntegrityError
    );
  });

  it("TC-M4-U-08 & HO-11: computes two-commit graph diff + incompatibility and runs headless batch CLI", () => {
    const baseOut = analyzeLocalDirectory(path.join(FIXTURES, "f21-diff-base"));
    const headOut = analyzeLocalDirectory(path.join(FIXTURES, "f22-diff-head"));
    const { diff } = computeGraphDiff(
      { repositoryId: "r1", schemaVersion: "1.0.0", extractorVersion: baseOut.extractorVersion, configHash: baseOut.configHash, nodes: baseOut.dependencyGraph.nodes, edges: baseOut.dependencyGraph.edges, cycles: baseOut.dependencyGraph.cycles, repoVector: baseOut.dependencyGraph.repoVector },
      { repositoryId: "r1", schemaVersion: "1.0.0", extractorVersion: headOut.extractorVersion, configHash: headOut.configHash, nodes: headOut.dependencyGraph.nodes, edges: headOut.dependencyGraph.edges, cycles: headOut.dependencyGraph.cycles, repoVector: headOut.dependencyGraph.repoVector }
    );
    assert.equal(diff.compatible, true);
    assert.deepEqual(diff.nodesAdded, ["src/services/userService.ts"]);
    assert.ok(diff.violationsResolved >= 1);

    const incompat = computeGraphDiff(
      { repositoryId: "r1", schemaVersion: "1.0.0", extractorVersion: "1.0.0", configHash: "hashA", nodes: [], edges: [], cycles: [], repoVector: {} },
      { repositoryId: "r1", schemaVersion: "1.0.0", extractorVersion: "1.0.0", configHash: "hashB", nodes: [], edges: [], cycles: [], repoVector: {} }
    );
    assert.equal(incompat.diff.compatible, false);
    assert.equal(incompat.diff.incompatibleReason, "CONFIG_DIFFERS");

    const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), "gituni-batch-"));
    try {
      const summaries = runHeadlessBatch([path.join(FIXTURES, "f13-barrels")], tmpOut);
      assert.equal(summaries.length, 1);
      assert.equal(fs.existsSync(summaries[0]!.gnnExportFile), true);
      assert.equal(fs.existsSync(path.join(tmpOut, "batch-manifest.json")), true);
    } finally {
      fs.rmSync(tmpOut, { recursive: true, force: true });
    }
  });
});
