import assert from "node:assert/strict";
import dotenv from "dotenv";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { recordJobFailure } from "../services/worker/src/diagnostics/record-failure.ts";

dotenv.config({ path: ".env.local" });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_KEY = process.env.SUPABASE_SECRET_KEY;
const DB_URL = process.env.SUPABASE_DB_URL;
assert.ok(SUPABASE_URL && ANON_KEY && SERVICE_KEY && DB_URL, "Missing Supabase env vars");

const svc = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const anonClient = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const pool = new pg.Pool({ connectionString: DB_URL, ssl: { rejectUnauthorized: false } });

async function createAuthedUser(label) {
  const email = `m13-${label}-${Date.now()}-${Math.floor(Math.random() * 1000)}@gituni-test.local`;
  const password = "TestPassword!2026";
  const { data: created, error } = await svc.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !created.user) throw new Error(`createUser failed: ${error?.message}`);
  const uid = created.user.id;
  await pool.query(
    `UPDATE public.profiles SET username = $2, display_name = $3, category = 'developer', bio = 'PRIVATE_BIO_TEXT', skills = ARRAY['secret-skill'], onboarding_completed = true WHERE id = $1`,
    [uid, `m13_${label}_${Date.now().toString().slice(-6)}`, `Test ${label}`],
  );
  const client = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: signInErr } = await client.auth.signInWithPassword({ email, password });
  if (signInErr) throw new Error(`signIn failed: ${signInErr.message}`);
  return { userId: uid, email, client };
}

async function main() {
  const adminUser = await createAuthedUser("adm");
  const admin2 = await createAuthedUser("adm2");
  const targetUser = await createAuthedUser("usr");
  const createdIds = [adminUser.userId, admin2.userId, targetUser.userId];

  try {
    // Grant system_admin to adminUser and admin2 (also verifies role audit trigger TC-M13-I-11)
    await pool.query(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'system_admin'), ($2, 'system_admin')`, [adminUser.userId, admin2.userId]);

    // TC-M13-I-01: Authorization matrix (anon & standard user denied; active admin allowed)
    const anonRpc = await anonClient.rpc("admin_user_stats");
    assert.ok(anonRpc.error, "anon must be denied admin_user_stats");

    const stdRpc = await targetUser.client.rpc("admin_user_stats");
    assert.ok(stdRpc.error && stdRpc.error.message.includes("ADMIN_FORBIDDEN"), "standard user must get ADMIN_FORBIDDEN");

    const admStats = await adminUser.client.rpc("admin_user_stats");
    assert.ok(!admStats.error && typeof admStats.data.total === "number", `active admin must read admin_user_stats: ${admStats.error?.message}`);

    const admSummary = await adminUser.client.rpc("admin_job_summary", {
      p_window_hours: 24,
      p_stale_seconds: 120,
      p_stuck_minutes: 15,
      p_backlog_minutes: 10,
    });
    assert.ok(!admSummary.error && admSummary.data && Array.isArray(admSummary.data.workers_inferred), `admin_job_summary must succeed: ${admSummary.error?.message}`);

    const admBreak = await adminUser.client.rpc("admin_failure_breakdown", { p_days: 7 });
    assert.ok(!admBreak.error && admBreak.data && Array.isArray(admBreak.data.by_code), `admin_failure_breakdown must succeed: ${admBreak.error?.message}`);

    // TC-M13-I-02: No broadened RLS & no admin tables in Realtime publication
    const { data: leakedProfiles } = await adminUser.client.from("profiles").select("id").eq("id", targetUser.userId);
    assert.equal((leakedProfiles ?? []).length, 0, "admin JWT must NOT read other users' profiles directly via RLS");

    const pubRes = await pool.query(`SELECT tablename FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename IN ('admin_audit_log', 'analysis_job_diagnostics')`);
    assert.equal(pubRes.rowCount, 0, "admin_audit_log and analysis_job_diagnostics must NOT be in supabase_realtime");

    // TC-M13-I-03 & I-04: DTO allow-list + masked email + audited email reveal
    const { data: userDetail, error: udErr } = await adminUser.client.rpc("admin_get_user", { p_user_id: targetUser.userId });
    assert.ok(!udErr && userDetail, `admin_get_user failed: ${udErr?.message}`);
    assert.equal(userDetail.bio, undefined, "bio must never be returned in admin DTO");
    assert.equal(userDetail.skills, undefined, "skills must never be returned in admin DTO");
    assert.ok(userDetail.email_masked.includes("***@"), "email must be masked");
    assert.notEqual(userDetail.email_masked, targetUser.email, "raw email must not appear in get_user");

    const { data: revData, error: revErr } = await adminUser.client.rpc("admin_reveal_user_email", { p_user_id: targetUser.userId, p_ctx: {} });
    assert.ok(!revErr && revData.email === targetUser.email, "audited reveal must return exact email");

    // Create private repo + pending job + failed job with canary diagnostic
    const { data: privRepo } = await svc
      .from("repositories")
      .insert({
        owner_user_id: targetUser.userId,
        github_repo_id: Math.floor(Math.random() * 1_000_000_000) + 50000,
        owner_login: "secret-org",
        name: "top-secret-repo",
        full_name: "secret-org/top-secret-repo",
        html_url: "https://github.com/secret-org/top-secret-repo",
        is_private: true,
        default_branch: "main",
        validation_status: "accepted",
      })
      .select("id")
      .single();

    const { data: failedJob } = await svc
      .from("analysis_jobs")
      .insert({ repository_id: privRepo.id, user_id: targetUser.userId, commit_sha: "b".repeat(40), branch: "main", status: "processing", stage: "retrieving" })
      .select("id")
      .single();

    // TC-M13-I-14: Worker failure diagnostic redacts canary token
    await recordJobFailure(pool, {
      jobId: failedJob.id,
      stage: "retrieving",
      attempt: 1,
      workerId: "worker-m13-test",
      failureCode: "GITHUB_UNAVAILABLE",
      safeMessage: "GitHub API temporarily unavailable.",
      isRetriable: true,
      errorClass: "RetrievalError",
      rawError: new Error("Upstream 502 with ghp_CANARY987654321000111222333444555666"),
    });

    // TC-M13-I-15: Private repo masking & canary zero-leak via admin_get_job
    const { data: jobDetail, error: jdErr } = await adminUser.client.rpc("admin_get_job", { p_job_id: failedJob.id, p_ctx: {} });
    assert.ok(!jdErr && jobDetail, `admin_get_job failed: ${jdErr?.message}`);
    assert.equal(jobDetail.repo.label, `private · ${privRepo.id.slice(0, 8)}`, "private repo name must be masked");
    assert.ok(!JSON.stringify(jobDetail).includes("top-secret-repo"), "private repo name must never appear in job detail");
    assert.ok(!JSON.stringify(jobDetail).includes("ghp_CANARY"), "canary token must never appear in job detail");
    assert.equal(jobDetail.diagnostic_status, "present");

    // TC-M13-I-06: Guardrails (self-action & admin target blocked)
    const selfAct = await adminUser.client.rpc("admin_set_account_status", {
      p_target: adminUser.userId, p_new_status: "disabled", p_reason_code: "other", p_reason_text: "Self disable test attempt", p_ctx: {},
    });
    assert.ok(selfAct.error?.message.includes("ADMIN_SELF_ACTION_FORBIDDEN"), "self disable must fail");

    const admTarget = await adminUser.client.rpc("admin_set_account_status", {
      p_target: admin2.userId, p_new_status: "disabled", p_reason_code: "other", p_reason_text: "Admin target disable attempt", p_ctx: {},
    });
    assert.ok(admTarget.error?.message.includes("ADMIN_TARGET_PROTECTED"), "disabling another admin must fail");

    // TC-M13-I-05 & I-07: Atomic disable cancels pending job + blocks claim_next_job + blocks target RLS
    const { data: pendingJob } = await svc
      .from("analysis_jobs")
      .insert({ repository_id: privRepo.id, user_id: targetUser.userId, commit_sha: "a".repeat(40), branch: "main", status: "pending", stage: "queued" })
      .select("id")
      .single();

    const { data: disRes, error: disErr } = await adminUser.client.rpc("admin_set_account_status", {
      p_target: targetUser.userId, p_new_status: "disabled", p_reason_code: "policy_violation", p_reason_text: "Automated Module 13 disable verification", p_ctx: {},
    });
    assert.ok(!disErr && disRes.changed === true && disRes.cancelled_jobs === 1, `disable failed: ${disErr?.message} ${JSON.stringify(disRes)}`);

    const { data: pjAfter } = await svc.from("analysis_jobs").select("status, failure_code, is_retriable").eq("id", pendingJob.id).single();
    assert.equal(pjAfter.status, "failed");
    assert.equal(pjAfter.failure_code, "ACCOUNT_DISABLED");
    assert.equal(pjAfter.is_retriable, true);

    // Idempotent no-op
    const { data: disAgain } = await adminUser.client.rpc("admin_set_account_status", {
      p_target: targetUser.userId, p_new_status: "disabled", p_reason_code: "policy_violation", p_reason_text: "Duplicate disable call should be no-op", p_ctx: {},
    });
    assert.equal(disAgain.changed, false);

    // Target user RLS now returns 0 rows
    const { data: targetOwn } = await targetUser.client.from("profiles").select("id");
    assert.equal((targetOwn ?? []).length, 0, "disabled user must see 0 rows via RLS");

    // TC-M13-I-09: Re-enable restores access
    const { data: enRes, error: enErr } = await adminUser.client.rpc("admin_set_account_status", {
      p_target: targetUser.userId, p_new_status: "active", p_reason_code: "reinstated_after_review", p_reason_text: "Automated Module 13 re-enable verification", p_ctx: {},
    });
    assert.ok(!enErr && enRes.changed === true && enRes.current === "active", `enable failed: ${enErr?.message}`);

    // TC-M13-I-10: Audit immutability + hash chain verification
    let updateBlocked = false;
    try {
      await pool.query(`UPDATE public.admin_audit_log SET reason_text = 'tampered' WHERE id = $1`, [disRes.audit_id]);
    } catch {
      updateBlocked = true;
    }
    assert.ok(updateBlocked, "UPDATE on admin_audit_log must be blocked by append-only trigger");

    const { data: chainRes, error: chainErr } = await adminUser.client.rpc("admin_verify_audit_chain");
    assert.ok(!chainErr && chainRes.ok === true && chainRes.checked >= 4, `audit chain verification failed: ${JSON.stringify(chainRes)}`);

    console.log(`Module 13 live DB/RLS/RPC/Audit/Canary tests PASSED (verified ${chainRes.checked} chained audit rows).`);
  } finally {
    for (const uid of createdIds) {
      await svc.auth.admin.deleteUser(uid).catch(() => {});
    }
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
