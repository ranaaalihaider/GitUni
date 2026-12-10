import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { analyzeLocalDirectory } from "../analysis/run-static-analysis.ts";

function makeTempRepo(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gituni-sec-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

describe("5-Layer Secret & Credential Exposure Scanner", () => {
  it("detects provider keys, connection strings, committed .env, high entropy, and AST creds regardless of variable names without leaking raw values", () => {
    // Construct synthetic test tokens dynamically so repo push-protection never flags test fixtures
    const fakeGroq = ["gsk", "_", "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6"].join("");
    const fakeGhp = ["ghp", "_", "9x8W7v6U5t4S3r2Q1p0O9n8M7l6K5j4H3g2F"].join("");
    const fakeConn = ["postgres", "ql://admin:Sup3rS3cretPw", "@db.prod.internal:5432/app"].join("");
    const fakeUnknownHighEntropy = ["K9mP4xQ7vL2n", "R8wT5zB3cF6hJ1dY0sA9eU"].join("");
    const fakeLowEntropyPass = "CompanyProd2026!";

    const dir = makeTempRepo({
      "package.json": JSON.stringify({ name: "sec-test", dependencies: { next: "15.0.0" } }),
      "tsconfig.json": JSON.stringify({ compilerOptions: { strict: true } }),
      ".env.local": [
        `MY_RANDOM_VAR=${fakeGroq}`,
        "NEXT_PUBLIC_SITE_URL=https://example.com",
        "PRIVATE_WEBHOOK_SALT=prod_internal_salt_987",
      ].join("\n"),
      ".env.example": [
        "GROQ_API_KEY=your_api_key_here",
        "DATABASE_URL=postgresql://user:password@localhost:5432/example",
      ].join("\n"),
      "src/app/page.tsx": [
        "export default function Page() {",
        `  const banana = "${fakeUnknownHighEntropy}";`,
        `  const xyz = "${fakeGhp}";`,
        `  const conn = "${fakeConn}";`,
        `  const dbPassword = "${fakeLowEntropyPass}";`,
        "  const safePassword = process.env.DB_PASSWORD;",
        "  return { banana, xyz, conn, dbPassword, safePassword };",
        "}",
      ].join("\n"),
    });

    try {
      const out = analyzeLocalDirectory(dir);
      const sec = out.findings.filter((f) => f.category === "security_secret");
      const rules = new Set(sec.map((f) => f.rule_id));

      // Layer 1: Provider signatures (even with random variable names MY_RANDOM_VAR and xyz)
      assert.ok(rules.has("SEC-GROQ-KEY"), "Should detect Groq key by signature");
      assert.ok(rules.has("SEC-GITHUB-TOKEN"), "Should detect GitHub token by signature");
      // Layer 2: Connection string with embedded password
      assert.ok(rules.has("SEC-CONN-STRING"), "Should detect connection string password");
      // Layer 3: Tracked .env.local flagged, safe .env.example ignored, NEXT_PUBLIC_ ignored
      assert.ok(sec.some((f) => f.rule_id === "SEC-ENV-EXPOSED" && f.path === ".env.local"), "Should flag committed .env.local");
      assert.ok(!sec.some((f) => f.path === ".env.example"), "Should NOT flag safe .env.example placeholders");
      assert.ok(!sec.some((f) => f.title.includes("NEXT_PUBLIC_SITE_URL")), "Should ignore NEXT_PUBLIC_ env vars");
      // Layer 4: Variable-name-independent Shannon entropy on `const banana = "..."`
      assert.ok(rules.has("SEC-HIGH-ENTROPY"), "Should detect high-entropy unknown key on arbitrary variable name");
      // Layer 5: AST contextual hardcoded password (and safe process.env ignored)
      assert.ok(sec.some((f) => f.rule_id === "SEC-HARDCODED-CRED" && f.title.includes("dbPassword")), "Should detect hardcoded dbPassword via AST");
      assert.ok(!sec.some((f) => f.title.includes("safePassword")), "Should ignore process.env.DB_PASSWORD");

      // Zero-leak guarantee: NONE of the raw secret strings may appear anywhere in findings
      const serialized = JSON.stringify(sec);
      for (const secret of [fakeGroq, fakeGhp, fakeConn, fakeUnknownHighEntropy, fakeLowEntropyPass]) {
        assert.ok(!serialized.includes(secret), `Raw secret leaked into finding output!`);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
