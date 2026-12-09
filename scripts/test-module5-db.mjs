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
  const email = `m5-${label}-${Date.now()}@gituni-test.local`;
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
  let uploadedGnn = null;
  try {
    const { data: repo } = await admin
      .from("repositories")
      .insert({
        owner_user_id: userA.userId, github_repo_id: Math.floor(Math.random() * 1_000_000_000) + 30000,
        owner_login: "gituni-test", name: "f05-m5", full_name: `gituni-test/f05-m5-${Date.now()}`,
        html_url: "https://github.com/gituni-test/f05-m5", default_branch: "main", validation_status: "accepted",
      })
      .select("id")
      .single();
    assert.ok(repo);

    const sha = "5".repeat(40);
    const { data: job } = await admin.from("analysis_jobs").insert({ repository_id: repo.id, user_id: userA.userId, commit_sha: sha, branch: "main", status: "processing", stage: "analyzing", progress: 50 }).select("id").single();
    const analysis = analyzeLocalDirectory(path.resolve("fixtures/f05-schemas"));
    const snapId = await saveSnapshotAtomic(pool, { jobId: job.id, repositoryId: repo.id, userId: userA.userId, commitSha: sha, branch: "main", commitMessageFirstLine: "m5", isPrivate: false, retrievingMs: 5, totalStartMs: Date.now() - 20 }, analysis);

    const { data: gs } = await admin.from("graph_snapshots").select("id, gnn_export_path").eq("analysis_snapshot_id", snapId).single();
    uploadedGnn = gs.gnn_export_path;

    // 1. Insert cached diagram definition + export audit log
    const { data: diag, error: dErr } = await admin
      .from("diagram_definitions")
      .insert({
        graph_snapshot_id: gs.id, diagram_type: "er", options: { detailLevel: "folder" }, options_hash: "opt-hash-1",
        generator_version: "1.0.0", status: "available", definition: { schema_version: "1.0" }, definition_hash: "def-hash-1",
        estimated: false, created_by: userA.userId,
      })
      .select("id")
      .single();
    assert.ok(!dErr && diag, `Diagram insert failed: ${dErr?.message}`);

    const { error: expErr } = await admin.from("diagram_exports").insert({ diagram_id: diag.id, format: "svg", created_by: userA.userId, byte_size: 1024 });
    assert.ok(!expErr, `Export audit insert failed: ${expErr?.message}`);

    // 2. Verify owner vs cross-user RLS
    const { data: ownerDiags } = await userA.client.from("diagram_definitions").select("id").eq("id", diag.id);
    const { data: otherDiags } = await userB.client.from("diagram_definitions").select("id").eq("id", diag.id);
    assert.equal(ownerDiags?.length, 1, "Owner reads cached diagram");
    assert.equal(otherDiags?.length, 0, "Other user blocked from cached diagram");

    const { data: ownerExp } = await userA.client.from("diagram_exports").select("id").eq("diagram_id", diag.id);
    const { data: otherExp } = await userB.client.from("diagram_exports").select("id").eq("diagram_id", diag.id);
    assert.equal(ownerExp?.length, 1, "Owner reads export audit log");
    assert.equal(otherExp?.length, 0, "Other user blocked from export audit log");

    // 3. Verify immutability trigger on diagram_definitions (RL-STORE-02)
    await assert.rejects(() => pool.query("UPDATE public.diagram_definitions SET status = 'failed' WHERE id = $1", [diag.id]), /immutable/i);
    await assert.rejects(() => pool.query("DELETE FROM public.diagram_definitions WHERE id = $1", [diag.id]), /immutable/i);

    // 4. Verify cascade delete via delete_repository_data()
    const { data: deleted, error: delErr } = await userA.client.rpc("delete_repository_data", { p_repo_id: repo.id });
    assert.ok(!delErr && deleted === true, `Cascade delete failed: ${delErr?.message}`);
    const { rows: rem } = await pool.query("SELECT id FROM public.diagram_definitions WHERE id = $1", [diag.id]);
    assert.equal(rem.length, 0, "Diagram definitions cascaded cleanly on repo delete");

    console.log("PASS: Module 5 live DB diagram cache, export audit, RLS isolation, immutability, and cascade delete verified!");
  } finally {
    if (uploadedGnn) await admin.storage.from("graph-exports").remove([uploadedGnn]).catch(() => {});
    await admin.auth.admin.deleteUser(userA.userId).catch(() => {});
    await admin.auth.admin.deleteUser(userB.userId).catch(() => {});
    await pool.end();
  }
}

main().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
