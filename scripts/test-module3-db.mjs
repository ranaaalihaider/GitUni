import assert from "node:assert/strict";
import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { analyzeLocalDirectory } from "../services/worker/src/analysis/run-static-analysis.ts";
import { saveSnapshotAtomic } from "../services/worker/src/persist/save-snapshot.ts";

dotenv.config({ path: ".env.local" });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_KEY = process.env.SUPABASE_SECRET_KEY;
const DB_URL = process.env.SUPABASE_DB_URL;

assert.ok(SUPABASE_URL && ANON_KEY && SERVICE_KEY && DB_URL, "Missing Supabase env vars");

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const pool = new pg.Pool({ connectionString: DB_URL, ssl: { rejectUnauthorized: false } });

async function createAuthedUser(label) {
  const email = `m3-${label}-${Date.now()}@gituni-test.local`;
  const password = "TestPassword!2026";
  const { data: created, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !created.user) throw new Error(`createUser failed: ${error?.message}`);
  const client = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: signInErr } = await client.auth.signInWithPassword({ email, password });
  if (signInErr) throw new Error(`signIn failed: ${signInErr.message}`);
  return { userId: created.user.id, client };
}

async function main() {
  const userA = await createAuthedUser("owner");
  const userB = await createAuthedUser("other");
  try {
    const { data: repo, error: repoErr } = await admin
      .from("repositories")
      .insert({
        owner_user_id: userA.userId,
        github_repo_id: Math.floor(Math.random() * 1_000_000_000) + 10000,
        owner_login: "gituni-test",
        name: "f05-schemas",
        full_name: `gituni-test/f05-schemas-${Date.now()}`,
        html_url: "https://github.com/gituni-test/f05-schemas",
        default_branch: "main",
        validation_status: "accepted",
      })
      .select("id")
      .single();
    assert.ok(!repoErr && repo, `Repo insert failed: ${repoErr?.message}`);

    const sha = "a".repeat(40);
    const { data: job, error: jobErr } = await admin
      .from("analysis_jobs")
      .insert({ repository_id: repo.id, user_id: userA.userId, commit_sha: sha, branch: "main", status: "processing", stage: "analyzing", progress: 50 })
      .select("id")
      .single();
    assert.ok(!jobErr && job, `Job insert failed: ${jobErr?.message}`);

    // 1. Run real static analysis + atomic persistence (TC-M3-I-02)
    const analysis = analyzeLocalDirectory(path.resolve("fixtures/f05-schemas"));
    const snapshotId = await saveSnapshotAtomic(
      pool,
      {
        jobId: job.id, repositoryId: repo.id, userId: userA.userId,
        commitSha: sha, branch: "main", commitMessageFirstLine: "feat: schemas",
        isPrivate: false, retrievingMs: 12, totalStartMs: Date.now() - 50,
      },
      analysis
    );
    assert.ok(snapshotId, "Snapshot ID returned");

    // 2. Verify owner RLS access & cross-user isolation (SEC-1)
    const { data: ownerSnaps } = await userA.client.from("analysis_snapshots").select("id").eq("id", snapshotId);
    const { data: otherSnaps } = await userB.client.from("analysis_snapshots").select("id").eq("id", snapshotId);
    assert.equal(ownerSnaps?.length, 1, "Owner must read their snapshot");
    assert.equal(otherSnaps?.length, 0, "Other user must NOT read owner snapshot");

    const { data: ownerFiles } = await userA.client.from("file_metrics").select("path").eq("snapshot_id", snapshotId);
    const { data: otherFiles } = await userB.client.from("file_metrics").select("path").eq("snapshot_id", snapshotId);
    assert.ok((ownerFiles?.length ?? 0) > 0, "Owner must read file_metrics");
    assert.equal(otherFiles?.length, 0, "Other user must NOT read file_metrics");

    const { data: ownerEntities } = await userA.client.from("schema_entities").select("name").eq("snapshot_id", snapshotId);
    assert.ok((ownerEntities?.length ?? 0) >= 6, "Schema entities persisted and readable by owner");

    // 3. Verify snapshot immutability trigger (RL-STORE-02)
    await assert.rejects(
      () => pool.query("UPDATE public.analysis_snapshots SET branch = 'hacked' WHERE id = $1", [snapshotId]),
      /immutable/i,
      "Direct UPDATE on analysis_snapshots must be blocked"
    );
    await assert.rejects(
      () => pool.query("DELETE FROM public.file_metrics WHERE snapshot_id = $1", [snapshotId]),
      /immutable/i,
      "Direct DELETE on file_metrics must be blocked"
    );

    // 4. Verify owner hard delete cascades cleanly via delete_repository_data()
    const { data: deleted, error: delErr } = await userA.client.rpc("delete_repository_data", { p_repo_id: repo.id });
    assert.ok(!delErr && deleted === true, `Owner delete_repository_data failed: ${delErr?.message}`);
    const { rows: afterDel } = await pool.query("SELECT id FROM public.analysis_snapshots WHERE id = $1", [snapshotId]);
    assert.equal(afterDel.length, 0, "Cascaded snapshot deletion succeeded");

    console.log("PASS: Module 3 live DB atomic persistence, RLS isolation, immutability, and cascade delete verified!");
  } finally {
    await admin.auth.admin.deleteUser(userA.userId).catch(() => {});
    await admin.auth.admin.deleteUser(userB.userId).catch(() => {});
    await pool.end();
  }
}

main().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
