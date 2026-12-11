import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildSanitizedDiagnostic } from "../diagnostics/build-diagnostic.ts";
import { normalizeRelativePath, redactDiagnosticText, sanitizeStackFrames } from "../diagnostics/redact.ts";

describe("Module 13 Worker Diagnostic Sanitizer (TC-M13-U-04/05/10)", () => {
  it("TC-M13-U-04: redacts all canary secrets, DB URLs, PEMs, high-entropy tokens, emails, IPs, and temp paths", () => {
    const canaries = [
      ["ghp", "_", "CANARY987654321000111222333444555666"].join(""),
      ["github_pat", "_", "11ABCDEF0123456789_canarySecretValue999999"].join(""),
      ["sb_secret", "_", "SyntheticCanaryToken000111_CANARY"].join(""),
      ["gsk", "_", "SyntheticGroqCanaryToken0123456789abcdefghij01234567"].join(""),
      ["eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9", "eyJzdWIiOiIxMjM0NTY3ODkwMTIzNCJ9", "SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"].join("."),
      ["postgres", "ql://postgres:SuperSecretPass99", "@db.example.supabase.co:5432/postgres"].join(""),
      ["AKIA", "IOSFODNN7EXAMPLE"].join(""),
      ["sk", "_live_", "51CanaryPaymentKey9999999999999"].join(""),
      "alice.dev@company.com",
      "192.168.18.126",
    ];
    const raw = `Error calling upstream: ${canaries.join(" | ")} | customEnv=MY_SUPER_ENV_SECRET_VALUE`;
    const res = redactDiagnosticText(raw, ["MY_SUPER_ENV_SECRET_VALUE"]);

    for (const c of canaries) {
      assert.ok(!res.text.includes(c), `Canary leaked: ${c}`);
    }
    assert.ok(!res.text.includes("MY_SUPER_ENV_SECRET_VALUE"));
    assert.ok(res.text.includes("[email]"));
    assert.ok(res.text.includes("[ip]"));
    assert.ok(res.rulesHit >= canaries.length);

    assert.equal(
      normalizeRelativePath(
        "C:\\Users\\ranaa\\AppData\\Local\\Temp\\gituni\\12345678-1234\\src\\app\\page.tsx",
        "C:\\Users\\ranaa\\AppData\\Local\\Temp\\gituni\\12345678-1234",
      ),
      "src/app/page.tsx",
    );
    assert.equal(normalizeRelativePath("/tmp/gituni/abcdef12-3456/../../etc/passwd"), "etc/passwd");
  });

  it("TC-M13-U-05: drops raw parser message text for StaticAnalysisError (RL-ADM-16) and redacts source blocks", () => {
    const diag = buildSanitizedDiagnostic({
      failureCode: "TOO_MANY_PARSE_FAILURES",
      stage: "parsing",
      errorClass: "StaticAnalysisError",
      retriable: false,
      attempt: 1,
      workerId: "worker-test-1",
      diagnosticCode: "TS1005",
      rawMessage: "Unexpected token near: const secret = 'private_client_business_logic';",
      failingFile: { path: "/tmp/gituni/job12345678/src/secret/billing.ts", line: 42 },
      workDir: "/tmp/gituni/job12345678",
    });

    assert.ok(!diag.message?.includes("private_client_business_logic"));
    assert.ok(diag.message?.includes("TS1005"));
    assert.deepEqual(diag.failing_file, { path: "src/secret/billing.ts", line: 42 });

    const codeMsg = [
      "import db from './db';",
      "export async function run() {",
      "  const x = await db.secret.findFirst();",
      "  return x;",
      "}",
    ].join("\n");
    const nonParse = buildSanitizedDiagnostic({
      failureCode: "ANALYSIS_FAILED",
      stage: "analyzing",
      errorClass: "UnknownError",
      retriable: true,
      attempt: 1,
      workerId: "worker-test-1",
      rawMessage: codeMsg,
    });
    assert.equal(nonParse.message, "[REDACTED]");
    assert.equal(nonParse.redaction.guard_hit, true);
  });

  it("TC-M13-U-10: stack frames filter to GitUni-owned paths only and exclude node_modules", () => {
    const rawStack = [
      "Error: boom",
      "    at downloadArchive (D:\\Study\\Gituni\\services\\worker\\src\\retrieval\\archive.ts:88:12)",
      "    at Object.<anonymous> (D:\\Study\\Gituni\\node_modules\\pg\\lib\\client.js:44:9)",
      "    at runStages (/app/services/worker/src/index.ts:66:5)",
    ].join("\n");
    const frames = sanitizeStackFrames(rawStack);
    assert.equal(frames.length, 2);
    assert.equal(frames[0], "services/worker/src/retrieval/archive.ts:88 downloadArchive");
    assert.equal(frames[1], "services/worker/src/index.ts:66 runStages");
  });
});
