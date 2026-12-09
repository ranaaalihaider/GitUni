import assert from "node:assert/strict";
import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { analyzeLocalDirectory } from "../services/worker/src/analysis/run-static-analysis.ts";
import { saveSnapshotAtomic } from "../services/worker/src/persist/save-snapshot.ts";
import { computeGraphDiff } from "../services/worker/src/graph/diff-graphs.ts";

dotenv.config({ path: ".env.local" });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_KEY = process.env.SUPABASE_SECRET_KEY;
const DB_URL = process.env.SUPABASE_DB_URL;
assert.ok(SUPABASE_URL && ANON_KEY && SERVICE_KEY && DB_URL, "Missing Supabase env vars");

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const pool = new pg.Pool({ connectionString: DB_URL, ssl: { rejectUnauthorized: false } });

async function createAuthedUser(label) {
  const email = `m4-${label}-${Date.now()}@gituni-test.local`;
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
  let uploadedObjectPath = null;
  try {
    const { data: repo } = await admin
      .from("repositories")
      .insert({
        owner_user_id: userA.userId, github_repo_id: Math.floor(Math.random() * 1_000_000_000) + 20000,
        owner_login: "gituni-test", name: "f18-relationships", full_name: `gituni-test/f18-${Date.now()}`,
        html_url: "https://github.com/gituni-test/f18", default_branch: "main", validation_status: "accepted",
      })
      .select("id")
      .single();
    assert.ok(repo);

    const sha1 = "1".repeat(40);
    const sha2 = "2".repeat(40);
    const { data: job1 } = await admin.from("analysis_jobs").insert({ repository_id: repo.id, user_id: userA.userId, commit_sha: sha1, branch: "main", status: "processing", stage: "analyzing", progress: 50 }).select("id").single();
    const { data: job2 } = await admin.from("analysis_jobs").insert({ repository_id: repo.id, user_id: userA.userId, commit_sha: sha2, branch: "main", status: "processing", stage: "analyzing", progress: 50 }).select("id").single();

    const a1 = analyzeLocalDirectory(path.resolve("fixtures/f18-relationships"));
    const a2 = analyzeLocalDirectory(path.resolve("fixtures/f22-diff-head"));
    const snap1 = await saveSnapshotAtomic(pool, { jobId: job1.id, repositoryId: repo.id, userId: userA.userId, commitSha: sha1, branch: "main", commitMessageFirstLine: "base", isPrivate: false, retrievingMs: 10, totalStartMs: Date.now() - 40 }, a1);
    const snap2 = await saveSnapshotAtomic(pool, { jobId: job2.id, repositoryId: repo.id, userId: userA.userId, commitSha: sha2, branch: "main", commitMessageFirstLine: "head", isPrivate: false, retrievingMs: 10, totalStartMs: Date.now() - 40 }, a2);

    // 1. Verify graph_snapshots + GNN export storage upload + owner/other RLS
    const { data: gsOwner } = await userA.client.from("graph_snapshots").select("*").eq("analysis_snapshot_id", snap1);
    const { data: gsOther } = await userB.client.from("graph_snapshots").select("*").eq("analysis_snapshot_id", snap1);
    assert.equal(gsOwner?.length, 1, "Owner reads graph_snapshot");
    assert.equal(gsOther?.length, 0, "Other user blocked from graph_snapshot");

    const gs1 = gsOwner[0];
    uploadedObjectPath = gs1.gnn_export_path;
    assert.ok(uploadedObjectPath, "gnn_export.json.gz uploaded write-once to Storage bucket graph-exports");

    const { data: dlOwner, error: dlOwnerErr } = await userA.client.storage.from("graph-exports").download(uploadedObjectPath);
    assert.ok(!dlOwnerErr && dlOwner, `Owner must download own GNN export: ${dlOwnerErr?.message}`);
    const { error: dlOtherErr } = await userB.client.storage.from("graph-exports").download(uploadedObjectPath);
    assert.ok(dlOtherErr, "Other user must be blocked from downloading owner GNN export");

    const { data: nodesOwner } = await userA.client.from("graph_nodes").select("id").eq("graph_snapshot_id", gs1.id);
    const { data: edgesOwner } = await userA.client.from("graph_edges").select("id").eq("graph_snapshot_id", gs1.id);
    const { data: unresOwner } = await userA.client.from("graph_unresolved").select("id").eq("graph_snapshot_id", gs1.id);
    assert.ok((nodesOwner?.length ?? 0) >= 10 && (edgesOwner?.length ?? 0) >= 10 && (unresOwner?.length ?? 0) >= 2);

    const { data: nodesOther } = await userB.client.from("graph_nodes").select("id").eq("graph_snapshot_id", gs1.id);
    assert.equal(nodesOther?.length, 0, "Other user blocked from graph_nodes");

    // 2. Verify graph_diffs insert + RLS
    const { data: gs2Row } = await admin.from("graph_snapshots").select("id").eq("analysis_snapshot_id", snap2).single();
    const { diff, diffHash } = computeGraphDiff(
      { repositoryId: repo.id, schemaVersion: "1.0.0", extractorVersion: a1.extractorVersion, configHash: a1.configHash, nodes: a1.dependencyGraph.nodes, edges: a1.dependencyGraph.edges, cycles: a1.dependencyGraph.cycles, repoVector: a1.dependencyGraph.repoVector },
      { repositoryId: repo.id, schemaVersion: "1.0.0", extractorVersion: a2.extractorVersion, configHash: a2.configHash, nodes: a2.dependencyGraph.nodes, edges: a2.dependencyGraph.edges, cycles: a2.dependencyGraph.cycles, repoVector: a2.dependencyGraph.repoVector }
    );
    await admin.from("graph_diffs").insert({ base_graph_snapshot_id: gs1.id, head_graph_snapshot_id: gs2Row.id, compatible: diff.compatible, incompatible_reason: diff.incompatibleReason, diff, diff_hash: diffHash });
    const { data: diffOwner } = await userA.client.from("graph_diffs").select("id").eq("base_graph_snapshot_id", gs1.id);
    const { data: diffOther } = await userB.client.from("graph_diffs").select("id").eq("base_graph_snapshot_id", gs1.id);
    assert.equal(diffOwner?.length, 1);
    assert.equal(diffOther?.length, 0);

    // 3. Verify immutability trigger on graph_nodes & graph_edges (RL-STORE-02)
    await assert.rejects(() => pool.query("UPDATE public.graph_nodes SET layer = 'unknown' WHERE graph_snapshot_id = $1", [gs1.id]), /immutable/i);
    await assert.rejects(() => pool.query("DELETE FROM public.graph_edges WHERE graph_snapshot_id = $1", [gs1.id]), /immutable/i);

    // 4. Verify cascade delete via delete_repository_data()
    const { data: deleted, error: delErr } = await userA.client.rpc("delete_repository_data", { p_repo_id: repo.id });
    assert.ok(!delErr && deleted === true, `Cascade delete failed: ${delErr?.message}`);
    const { rows: rem } = await pool.query("SELECT id FROM public.graph_snapshots WHERE id = $1", [gs1.id]);
    assert.equal(rem.length, 0, "All graph rows cascaded cleanly on repo delete");

    console.log("PASS: Module 4 live DB atomic persistence, Storage GNN export RLS, graph_diffs, immutability, and cascade delete verified!");
  } finally {
    if (uploadedObjectPath) await admin.storage.from("graph-exports").remove([uploadedObjectPath]).catch(() => {});
    await admin.auth.admin.deleteUser(userA.userId).catch(() => {});
    await admin.auth.admin.deleteUser(userB.userId).catch(() => {});
    await pool.end();
  }
}

main().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
