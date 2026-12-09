import fs from "node:fs";
import path from "node:path";
import { analyzeLocalDirectory } from "../analysis/run-static-analysis.ts";

export interface BatchEntrySummary {
  readonly repoDir: string;
  readonly name: string;
  readonly graphHash: string;
  readonly nodeCount: number;
  readonly edgeCount: number;
  readonly unresolvedCount: number;
  readonly gnnExportFile: string;
  readonly gnnExportSha256: string;
  readonly elapsedMs: number;
}

export function runHeadlessBatch(repoDirs: readonly string[], outDir: string): readonly BatchEntrySummary[] {
  fs.mkdirSync(outDir, { recursive: true });
  const summaries: BatchEntrySummary[] = [];
  for (const dir of repoDirs) {
    const abs = path.resolve(dir);
    const name = path.basename(abs).replace(/[^a-zA-Z0-9._-]/g, "_");
    const t0 = Date.now();
    const out = analyzeLocalDirectory(abs);
    const g = out.dependencyGraph;
    const gnnPath = path.join(outDir, `${name}.gnn.json.gz`);
    fs.writeFileSync(gnnPath, g.gnnExportGzip);
    summaries.push({
      repoDir: abs,
      name,
      graphHash: g.graphHash,
      nodeCount: g.nodes.length,
      edgeCount: g.edges.length,
      unresolvedCount: g.unresolved.length,
      gnnExportFile: gnnPath,
      gnnExportSha256: g.gnnExportSha256,
      elapsedMs: Date.now() - t0,
    });
  }
  fs.writeFileSync(path.join(outDir, "batch-manifest.json"), JSON.stringify({ generatedAt: new Date().toISOString(), count: summaries.length, entries: summaries }, null, 2), "utf8");
  return summaries;
}

function main(): void {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf("--out");
  const outDir = outIdx >= 0 && args[outIdx + 1] ? args[outIdx + 1]! : path.resolve("batch-exports");
  const dirs = args.filter((_, i) => i !== outIdx && i !== outIdx + 1);
  if (dirs.length === 0) {
    console.error("Usage: analyze-batch [--out <dir>] <repoDir1> [repoDir2 ...]");
    process.exit(1);
  }
  const results = runHeadlessBatch(dirs, outDir);
  console.log(JSON.stringify({ ok: true, count: results.length, outDir, results }, null, 2));
}

if (process.argv[1]?.endsWith("analyze-batch.ts")) {
  main();
}
