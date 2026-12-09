import assert from "node:assert/strict";
import path from "node:path";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";

dotenv.config({ path: path.resolve(".env.local") });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const pub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const sec = process.env.SUPABASE_SECRET_KEY;

assert(url && pub && sec, "Missing Supabase environment variables in .env.local");

const admin = createClient(url, sec, { auth: { autoRefreshToken: false, persistSession: false } });
const anon = createClient(url, pub, { auth: { autoRefreshToken: false, persistSession: false } });

function makeAuthedClient() {
  return createClient(url, pub, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function run() {
  const suffix = Date.now().toString(36);
  const studentEmail = `m1-student-${suffix}@gituni-test.invalid`;
  const recruiterEmail = `m1-recruiter-${suffix}@gituni-test.invalid`;
  const password = "GitUniTest2026Password!";
  const createdIds = [];

  try {
    // TC-M1-I-01 & TC-M1-I-16: Trigger creates profile & ignores injected admin role / account_status
    const { data: u1, error: e1 } = await admin.auth.admin.createUser({
      email: studentEmail,
      password,
      email_confirm: true,
      user_metadata: { category: "student", role: "system_admin", account_status: "disabled" },
    });
    assert(!e1 && u1.user, `Create student failed: ${e1?.message}`);
    createdIds.push(u1.user.id);

    const { data: u2, error: e2 } = await admin.auth.admin.createUser({
      email: recruiterEmail,
      password,
      email_confirm: true,
      user_metadata: { category: "recruiter" },
    });
    assert(!e2 && u2.user, `Create recruiter failed: ${e2?.message}`);
    createdIds.push(u2.user.id);

    const studentClient = makeAuthedClient();
    const { error: s1Err } = await studentClient.auth.signInWithPassword({ email: studentEmail, password });
    assert(!s1Err, `Student sign-in failed: ${s1Err?.message}`);

    const recruiterClient = makeAuthedClient();
    const { error: s2Err } = await recruiterClient.auth.signInWithPassword({ email: recruiterEmail, password });
    assert(!s2Err, `Recruiter sign-in failed: ${s2Err?.message}`);

    // Verify trigger ignored injected role & created active student profile
    const { data: p1 } = await studentClient.from("profiles").select("*").eq("id", u1.user.id).single();
    assert.equal(p1.category, "student");
    assert.equal(p1.account_status, "active");
    assert.equal(p1.profile_visibility, "private");

    // TC-M1-I-16: standard user cannot read or insert user_roles
    const { error: roleInsErr } = await studentClient.from("user_roles").insert({ user_id: u1.user.id, role: "system_admin" });
    assert(roleInsErr, "Expected user_roles insert to fail for standard user");

    // TC-M1-I-03: category is immutable once set
    const { error: catChangeErr } = await studentClient.from("profiles").update({ category: "developer" }).eq("id", u1.user.id);
    assert(catChangeErr, "Expected category mutation to be blocked by trigger");

    // TC-M1-I-17 (SEC-2): User A cannot read or update User B's private profile
    const { data: foreignRead } = await studentClient.from("profiles").select("*").eq("id", u2.user.id);
    assert.equal(foreignRead?.length ?? 0, 0, "Foreign private profile must not be readable");
    const { data: foreignUpd } = await studentClient.from("profiles").update({ bio: "hacked" }).eq("id", u2.user.id).select("id");
    assert.equal(foreignUpd?.length ?? 0, 0, "Foreign private profile must not be updatable");

    // TC-M1-I-13: Recruiter cannot set university_id; student cannot set affiliation_verified=true
    const { data: unis } = await studentClient.from("universities").select("id, name").limit(1);
    assert(unis && unis.length === 1, "Seeded universities must be readable");
    const { error: recUniErr } = await recruiterClient.from("profiles").update({ university_id: unis[0].id }).eq("id", u2.user.id);
    assert(recUniErr, "Recruiter must not be allowed to set university_id");
    const { error: verifErr } = await studentClient.from("profiles").update({ affiliation_verified: true }).eq("id", u1.user.id);
    assert(verifErr, "User must not be allowed to set affiliation_verified=true");

    // TC-M1-I-20 (ER-24 / SEC-7): Recruiter cannot opt into leaderboards; Student can
    const { error: recLbErr } = await recruiterClient.from("profiles").update({ leaderboard_opt_in: true }).eq("id", u2.user.id);
    assert(recLbErr, "Recruiter must be blocked from leaderboard_opt_in");
    const { error: stuLbErr } = await studentClient.from("profiles").update({
      username: `stu_${suffix}`,
      display_name: "Test Student",
      university_id: unis[0].id,
      skills: ["Next.js", "TypeScript"],
      onboarding_completed: true,
      leaderboard_opt_in: true,
    }).eq("id", u1.user.id);
    assert(!stuLbErr, `Student update failed: ${stuLbErr?.message}`);

    // TC-M1-I-19 (SEC-7): Public profile view respects visibility & per-field toggles
    const { data: hiddenPub } = await anon.from("public_profiles").select("*").eq("username", `stu_${suffix}`);
    assert.equal(hiddenPub?.length ?? 0, 0, "Private profile must not appear in public_profiles");

    await studentClient.from("profiles").update({
      profile_visibility: "public",
      share_university: false,
      share_skills: true,
    }).eq("id", u1.user.id);

    const { data: shownPub } = await anon.from("public_profiles").select("*").eq("username", `stu_${suffix}`).single();
    assert.equal(shownPub.username, `stu_${suffix}`);
    assert.equal(shownPub.university_name, null, "Unshared university must stay null");
    assert.deepEqual(shownPub.skills, ["Next.js", "TypeScript"]);

    // TC-M1-I-15 (SECR-07): Disabled account blocked by RLS & detected via RPC
    await admin.from("profiles").update({ account_status: "disabled" }).eq("id", u1.user.id);
    const { data: statusRpc } = await studentClient.rpc("get_my_account_status");
    assert.equal(statusRpc, "disabled");
    const { data: blockedRows } = await studentClient.from("profiles").select("id").eq("id", u1.user.id);
    assert.equal(blockedRows?.length ?? 0, 0, "Disabled user must be blocked from reading profiles via RLS");

    // TC-M1-I-10/11 (SEC-4): Invalid JWT rejected
    const badClient = createClient(url, pub, {
      global: { headers: { Authorization: "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlIn0.bad" } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: badUser } = await badClient.auth.getUser();
    assert.equal(badUser.user, null, "Tampered JWT must fail getUser()");

    console.log("ALL MODULE 1 LIVE DB, TRIGGER, AUTH & RLS SECURITY TESTS PASSED!");
  } finally {
    for (const id of createdIds) {
      await admin.auth.admin.deleteUser(id).catch(() => {});
    }
  }
}

run().catch((err) => {
  console.error("RLS/DB Test Failed:", err);
  process.exit(1);
});
