import assert from "node:assert/strict";
import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

dotenv.config({ path: path.resolve(".env.local") });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const pub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const sec = process.env.SUPABASE_SECRET_KEY;
const dbUrl = process.env.SUPABASE_DB_URL;

assert(url && pub && sec && dbUrl, "Missing Supabase env variables");

const admin = createClient(url, sec, { auth: { autoRefreshToken: false, persistSession: false } });
const makeAuthed = () => createClient(url, pub, { auth: { autoRefreshToken: false, persistSession: false } });

async function run() {
  const suffix = Date.now().toString(36);
  const emailA = `m2-a-${suffix}@gituni-test.invalid`;
  const emailB = `m2-b-${suffix}@gituni-test.invalid`;
  const pw = "GitUniMod2Test2026!";
  const createdIds = [];
  const pool = new pg.Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });

  try {
    const { data: uA } = await admin.auth.admin.createUser({ email: emailA, password: pw, email_confirm: true, user_metadata: { category: "developer" } });
    const { data: uB } = await admin.auth.admin.createUser({ email: emailB, password: pw, email_confirm: true, user_metadata: { category: "developer" } });
    createdIds.push(uA.user.id, uB.user.id);

    const clientA = makeAuthed();
    const clientB = makeAuthed();
    await clientA.auth.signInWithPassword({ email: emailA, password: pw });
    await clientB.auth.signInWithPassword({ email: emailB, password: pw });

    // TC-M2-I-18 (SECR-16): Authenticated client cannot read raw github_connections or diagnostics
    const { error: rawConnErr } = await clientA.from("github_connections").select("access_token_enc");
    assert(rawConnErr, "Authenticated client must be denied access to raw github_connections");
    const { error: diagErr } = await clientA.from("analysis_job_diagnostics").select("*");
    assert(diagErr, "Authenticated client must be denied access to analysis_job_diagnostics");

    // Seed one rejected repo and one accepted repo for User A
    const sha1 = "a".repeat(40);
    const sha2 = "b".repeat(40);
    const { data: rejRepo } = await admin.from("repositories").insert({
      owner_user_id: uA.user.id,
      github_repo_id: Math.floor(Math.random() * 1e9),
      full_name: "owner/not-next",
      owner_login: "owner",
      name: "not-next",
      html_url: "https://github.com/owner/not-next",
      validation_status: "rejected",
      validation_code: "NOT_NEXTJS",
    }).select("id").single();

    // TC-M2-I-05 (SEC-6): DB trigger rejects analysis_job for rejected repo
    const { error: sec6Err } = await admin.from("analysis_jobs").insert({
      repository_id: rejRepo.id,
      user_id: uA.user.id,
      commit_sha: sha1,
      branch: "main",
    });
    assert(sec6Err, "SEC-6 trigger must reject job creation for rejected repository");

    const { data: accRepo } = await admin.from("repositories").insert({
      owner_user_id: uA.user.id,
      github_repo_id: Math.floor(Math.random() * 1e9),
      full_name: "owner/next-ts-app",
      owner_login: "owner",
      name: "next-ts-app",
      html_url: "https://github.com/owner/next-ts-app",
      validation_status: "accepted",
      validation_code: "ACCEPTED",
    }).select("id").single();

    // TC-M2-I-08 (M2-F29): Partial unique index prevents duplicate active job for same (repo, sha)
    const { data: job1, error: j1Err } = await admin.from("analysis_jobs").insert({
      repository_id: accRepo.id,
      user_id: uA.user.id,
      commit_sha: sha1,
      branch: "main",
    }).select("id").single();
    assert(!j1Err && job1, `Job 1 insert failed: ${j1Err?.message}`);

    const { error: dupJobErr } = await admin.from("analysis_jobs").insert({
      repository_id: accRepo.id,
      user_id: uA.user.id,
      commit_sha: sha1,
      branch: "main",
    });
    assert(dupJobErr, "Duplicate active job for same (repo, commit_sha) must be blocked");

    // TC-M2-I-10 (M2-F27): Concurrent SKIP LOCKED worker claim claims job1 exactly once
    const [c1, c2] = await Promise.all([
      pool.query("SELECT id FROM public.claim_next_job('w-1')"),
      pool.query("SELECT id FROM public.claim_next_job('w-2')"),
    ]);
    const claimedIds = [...c1.rows, ...c2.rows].map((r) => r.id).filter((id) => id === job1.id);
    assert.equal(claimedIds.length, 1, "Exactly one worker must claim job1");

    // TC-M2-I-11 (REL-5): Stale heartbeat recovery resets job to pending (attempt=2)
    await pool.query("UPDATE public.analysis_jobs SET heartbeat_at = now() - interval '300 seconds' WHERE id = $1", [job1.id]);
    await pool.query("SELECT public.reap_stale_jobs(120)");
    const { rows: afterReap } = await pool.query("SELECT status, attempt FROM public.analysis_jobs WHERE id = $1", [job1.id]);
    assert.equal(afterReap[0].status, "pending");
    assert.equal(afterReap[0].attempt, 2);

    // TC-M2-I-15 (M2-F23): Comparison rejects identical commit SHAs, accepts distinct SHAs
    const { error: sameShaErr } = await admin.from("commit_comparisons").insert({
      user_id: uA.user.id,
      repository_id: accRepo.id,
      base_commit_sha: sha1,
      head_commit_sha: sha1,
    });
    assert(sameShaErr, "Identical base/head commit SHAs must be rejected");
    const { error: validCmpErr } = await admin.from("commit_comparisons").insert({
      user_id: uA.user.id,
      repository_id: accRepo.id,
      base_commit_sha: sha1,
      head_commit_sha: sha2,
    });
    assert(!validCmpErr, `Valid comparison insert failed: ${validCmpErr?.message}`);

    // TC-M2-I-20 (SEC-1): User B cannot see or delete User A's repos/jobs/comparisons
    const { data: bRepos } = await clientB.from("repositories").select("id").eq("id", accRepo.id);
    const { data: bJobs } = await clientB.from("analysis_jobs").select("id").eq("id", job1.id);
    assert.equal(bRepos?.length ?? 0, 0, "User B must not read User A's repository");
    assert.equal(bJobs?.length ?? 0, 0, "User B must not read User A's jobs");
    const { data: bDel } = await clientB.rpc("delete_repository_data", { p_repo_id: accRepo.id });
    assert.equal(bDel, false, "User B must not be able to delete User A's repository");

    // TC-M2-I-17: Owner hard-delete succeeds and cascades
    const { data: aDel } = await clientA.rpc("delete_repository_data", { p_repo_id: accRepo.id });
    assert.equal(aDel, true, "Owner delete_repository_data must succeed");

    console.log("ALL MODULE 2 LIVE DB, QUEUE, SEC-1/SEC-6/REL-5 & RLS TESTS PASSED!");
  } finally {
    await pool.end().catch(() => {});
    for (const id of createdIds) {
      await admin.auth.admin.deleteUser(id).catch(() => {});
    }
  }
}

run().catch((err) => {
  console.error("Module 2 DB/RLS Test Failed:", err);
  process.exit(1);
});
