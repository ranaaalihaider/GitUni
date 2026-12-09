import crypto from "node:crypto";
import {
  classifyGitHubHttpError,
  evaluateRepositoryEligibility,
  parseGitHubRepoUrl,
} from "../repository";
import {
  createSignedOAuthState,
  decryptSecret,
  encryptSecret,
  verifySignedOAuthState,
} from "../../crypto/token-crypto";
import {
  evaluateTarEntry,
  MAX_SINGLE_FILE_BYTES,
  resolveSafeDestPath,
} from "../../../../../../services/worker/src/retrieval/safety";

describe("TC-M2-U-01: GitHub URL parser & SSRF guard", () => {
  it("normalizes standard, .git, and /tree/branch URLs", () => {
    const a = parseGitHubRepoUrl("https://github.com/vercel/next.js.git");
    expect(a.ok && a.value.fullName).toBe("vercel/next.js");

    const b = parseGitHubRepoUrl("https://github.com/owner/app/tree/feature-1");
    expect(b.ok && b.value.branchHint).toBe("feature-1");
  });

  it("rejects non-GitHub hosts, HTTP, javascript:, and SSRF targets", () => {
    for (const bad of [
      "http://github.com/a/b",
      "https://evil.example/a/b",
      "http://169.254.169.254/latest/meta-data",
      "javascript:alert(1)",
      "https://github.com/only-owner",
      "https://github.com/owner/..",
    ]) {
      const res = parseGitHubRepoUrl(bad);
      expect(res.ok).toBe(false);
    }
  });
});

describe("TC-M2-U-02: AES-256-GCM token encryption & OAuth state CSRF", () => {
  const testKey = crypto.randomBytes(32).toString("base64");
  const wrongKey = crypto.randomBytes(32).toString("base64");

  it("round-trips encrypted tokens and rejects tampered ciphertext or wrong key", () => {
    const token = "gho_CANARY_TOKEN_1234567890";
    const enc = encryptSecret(token, testKey);
    expect(enc.ciphertextHex).not.toContain("CANARY");
    expect(decryptSecret(enc, testKey)).toBe(token);

    const flipped = enc.ciphertextHex.slice(0, -1) + (enc.ciphertextHex.endsWith("0") ? "1" : "0");
    expect(() => decryptSecret({ ...enc, ciphertextHex: flipped }, testKey)).toThrow();
    expect(() => decryptSecret(enc, wrongKey)).toThrow();
  });

  it("verifies signed OAuth state cookie and rejects wrong user or state", () => {
    const { state, cookieValue } = createSignedOAuthState("user-1", "public", "/repositories", testKey);
    expect(verifySignedOAuthState(cookieValue, state, "user-1", testKey)?.mode).toBe("public");
    expect(verifySignedOAuthState(cookieValue, "wrong-state", "user-1", testKey)).toBeNull();
    expect(verifySignedOAuthState(cookieValue, state, "user-2", testKey)).toBeNull();
  });
});

describe("TC-M2-U-03: GitHub rate-limit & transient error classification", () => {
  it("classifies 401, 429, 403 remaining=0, 502, and 404 accurately", () => {
    expect(classifyGitHubHttpError(401, {}).code).toBe("GITHUB_AUTH_REVOKED");
    const rl = classifyGitHubHttpError(403, { "x-ratelimit-remaining": "0", "retry-after": "45" });
    expect(rl.code).toBe("GITHUB_RATE_LIMITED");
    expect(rl.isRetriable).toBe(true);
    expect(rl.retryAfterSeconds).toBe(45);
    expect(classifyGitHubHttpError(502, {}).isRetriable).toBe(true);
    expect(classifyGitHubHttpError(404, {}).isRetriable).toBe(false);
  });
});

describe("TC-M2-U-04: Next.js + TS eligibility & tarball safety filters", () => {
  it("accepts valid Next.js + TS repo and rejects unsupported repos", () => {
    const valid = evaluateRepositoryEligibility({
      sizeKb: 1200,
      treePaths: ["package.json", "tsconfig.json", "src/app/page.tsx", "src/lib/util.ts"],
      packages: [{ path: "package.json", hasNext: true, hasTypeScriptDep: true, nextVersion: "16.0.0" }],
    });
    expect(valid.accepted).toBe(true);

    const noNext = evaluateRepositoryEligibility({
      sizeKb: 500,
      treePaths: ["package.json", "tsconfig.json", "src/App.tsx"],
      packages: [{ path: "package.json", hasNext: false, hasTypeScriptDep: true, nextVersion: null }],
    });
    expect(noNext.accepted).toBe(false);
    expect(noNext.code).toBe("NOT_NEXTJS");

    const jsHeavy = evaluateRepositoryEligibility({
      sizeKb: 500,
      treePaths: ["package.json", "tsconfig.json", "a.ts", "b.js", "c.js", "d.jsx"],
      packages: [{ path: "package.json", hasNext: true, hasTypeScriptDep: true, nextVersion: "16.0.0" }],
    });
    expect(jsHeavy.accepted).toBe(false);
    expect(jsHeavy.code).toBe("TS_NOT_PRIMARY");

    const tooLarge = evaluateRepositoryEligibility({
      sizeKb: 200_000,
      treePaths: ["package.json", "a.ts"],
      packages: [{ path: "package.json", hasNext: true, hasTypeScriptDep: true, nextVersion: "16.0.0" }],
    });
    expect(tooLarge.accepted).toBe(false);
    expect(tooLarge.code).toBe("REPO_TOO_LARGE");
  });

  it("blocks zip-slip, symlinks, node_modules, and oversized files during tarball extract", () => {
    expect(evaluateTarEntry({ rawName: "repo-abc/../../etc/passwd", type: "file", size: 10 }).extract).toBe(false);
    expect(evaluateTarEntry({ rawName: "repo-abc/src/link.ts", type: "symlink", size: 10 }).extract).toBe(false);
    expect(evaluateTarEntry({ rawName: "repo-abc/node_modules/a/index.js", type: "file", size: 10 }).extract).toBe(false);
    expect(evaluateTarEntry({ rawName: "repo-abc/src/huge.ts", type: "file", size: MAX_SINGLE_FILE_BYTES + 1 }).extract).toBe(false);
    expect(evaluateTarEntry({ rawName: "repo-abc/src/app/page.tsx", type: "file", size: 200 }).relativePath).toBe("src/app/page.tsx");
    expect(evaluateTarEntry({ rawName: "repo-abc/prisma/schema.prisma", type: "file", size: 200 }).extract).toBe(true);
    expect(resolveSafeDestPath("/tmp/work", "../escape.ts")).toBeNull();
  });
});
