import dns from "node:dns";
import fsp from "node:fs/promises";
import { runPublicAnalysis } from "../analysis/public-repo.ts";
import { StaticAnalysisError } from "../analysis/run-static-analysis.ts";
import { RetrievalError } from "../retrieval/archive.ts";

dns.setDefaultResultOrder("ipv4first");

async function main(): Promise<void> {
  const [owner, name, outputPath] = process.argv.slice(2);
  if (!owner || !name || !outputPath) {
    process.stderr.write("Usage: analyze-public-repo.ts <owner> <repo> <outputPath>\n");
    process.exit(2);
  }
  try {
    const result = await runPublicAnalysis(owner, name);
    await fsp.writeFile(outputPath, JSON.stringify(result), "utf8");
  } catch (err) {
    const code = err instanceof RetrievalError || err instanceof StaticAnalysisError ? err.code : "ANALYSIS_FAILED";
    const message = err instanceof RetrievalError || err instanceof StaticAnalysisError
      ? err.message
      : "Public repository analysis failed. Verify the repository is a public TypeScript/JavaScript project.";
    await fsp.writeFile(outputPath, JSON.stringify({ ok: false, code, message }), "utf8").catch(() => {});
    process.exit(1);
  }
}

void main();
