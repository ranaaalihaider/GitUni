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

  it("catches .env secrets containing dummy/test substrings, whsec_/sk_test_, process.env fallback creds, and ignores .ts file paths", () => {
    const dir = makeTempRepo({
      "package.json": JSON.stringify({ name: "sec-regression", dependencies: { next: "15.0.0" } }),
      "tsconfig.json": JSON.stringify({ compilerOptions: { strict: true } }),
      ".env": [
        "DATABASE_URL=postgresql://eventsphere_admin:DummyDbPass2026!@localhost:5407/eventsphere_db?schema=public",
        "JWT_SECRET=dummy_jwt_signing_secret_eventsphere_2026_x9k2m7p4",
        "PAYMENT_API_KEY=sk_test_dummy_eventsphere_9f8e7d6c5b4a3210fedcba9876543210",
        "WEBHOOK_SIGNING_SECRET=whsec_dummy_eventsphere_7c6b5a4938271605f4e3d2c1b0a98765",
        "ADMIN_BASIC_AUTH_PASS=DummyAdminPass#2026",
      ].join("\n"),
      "src/services/pricingAndTelemetryService.ts": [
        "export const FILE_REF = 'services/pricingAndTelemetryService.ts';",
        "export const FALLBACK_DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://eventsphere_admin:DummyDbPass2026!@localhost:5407/eventsphere_db';",
        "export const CRM = { apiToken: 'evs_crm_dummy_bearer_2e4d6c8a0f1b3d5e7a9c1e3b5d7f9a2c', password: 'DummyCrmPassword#2026!' } as const;",
      ].join("\n"),
    });
    try {
      const out = analyzeLocalDirectory(dir);
      const sec = out.findings.filter((f) => f.category === "security_secret");
      assert.equal(sec.filter((f) => f.path === ".env").length, 5, "All 5 committed .env secrets must be detected");
      assert.ok(sec.some((f) => f.rule_id === "SEC-STRIPE-KEY"), "Should detect sk_test_ key");
      assert.ok(sec.some((f) => f.rule_id === "SEC-WEBHOOK-SECRET"), "Should detect whsec_ signing secret");
      assert.ok(sec.some((f) => f.path === "src/services/pricingAndTelemetryService.ts" && f.rule_id === "SEC-CONN-STRING"), "Should detect fallback DB URL");
      assert.ok(sec.some((f) => f.path === "src/services/pricingAndTelemetryService.ts" && f.line_start === 3), "Should detect CRM apiToken/password");
      assert.ok(!sec.some((f) => f.line_start === 1 && f.path === "src/services/pricingAndTelemetryService.ts"), "Must NOT falsely flag .ts file paths");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("ignores template connection strings like YOUR_DB_USER:YOUR_DB_PASSWORD in .env.example while still catching real passwords", () => {
    const dir = makeTempRepo({
      "package.json": JSON.stringify({ name: "sec-template", dependencies: { next: "15.0.0" } }),
      "tsconfig.json": JSON.stringify({ compilerOptions: { strict: true } }),
      ".env.example": [
        "DATABASE_URL=postgresql://YOUR_DB_USER:YOUR_DB_PASSWORD@localhost:5450/meridian_treasury_db?schema=public",
        "REDIS_URL=redis://user:CHANGE_ME@localhost:6379",
        "MONGO_URL=mongodb://db_user:DB_PASSWORD@127.0.0.1:27017/app",
      ].join("\n"),
      "src/app/page.tsx": "export default function Page() { return null; }\n",
    });
    try {
      const out = analyzeLocalDirectory(dir);
      const sec = out.findings.filter((f) => f.category === "security_secret");
      assert.equal(sec.length, 0, `Expected 0 false positives on .env.example templates, got: ${JSON.stringify(sec)}`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
