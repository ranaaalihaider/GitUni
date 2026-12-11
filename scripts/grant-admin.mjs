import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";

dotenv.config({ path: path.resolve(".env.local") });

const args = process.argv.slice(2);
const revoke = args.includes("--revoke");
const email = args.find((a) => !a.startsWith("--"))?.trim().toLowerCase();

if (!email || !email.includes("@")) {
  console.error("Usage: node scripts/grant-admin.mjs <user-email> [--revoke]");
  process.exit(1);
}

const dbUrl = process.env.SUPABASE_DB_URL;
if (!dbUrl) {
  console.error("Missing SUPABASE_DB_URL in .env.local");
  process.exit(1);
}

async function main() {
  const client = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const userRes = await client.query(
      `SELECT u.id, u.email_confirmed_at, p.id AS profile_id, p.username::text AS username, p.account_status::text AS account_status
       FROM auth.users u
       LEFT JOIN public.profiles p ON p.id = u.id
       WHERE lower(u.email) = $1
       LIMIT 1`,
      [email],
    );
    const target = userRes.rows[0];
    if (!target) {
      console.error("Refused: no registered user matches that email.");
      process.exit(1);
    }
    if (!target.profile_id) {
      console.error("Refused: user has no profile row.");
      process.exit(1);
    }
    if (!revoke && !target.email_confirmed_at) {
      console.error("Refused: cannot grant system_admin to an unverified email account.");
      process.exit(1);
    }
    if (!revoke && target.account_status !== "active") {
      console.error("Refused: cannot grant system_admin to a disabled account.");
      process.exit(1);
    }

    if (revoke) {
      const activeAdmins = await client.query(
        `SELECT ur.user_id
         FROM public.user_roles ur
         JOIN public.profiles p ON p.id = ur.user_id
         WHERE ur.role = 'system_admin' AND p.account_status = 'active'`,
      );
      const isTargetActiveAdmin = activeAdmins.rows.some((r) => r.user_id === target.id);
      if (isTargetActiveAdmin && activeAdmins.rows.length <= 1) {
        console.error("Refused: cannot revoke the last active system_admin account.");
        process.exit(1);
      }
      await client.query(
        `DELETE FROM public.user_roles WHERE user_id = $1 AND role = 'system_admin'`,
        [target.id],
      );
      console.log(`Revoked system_admin from ${target.username ?? target.id.slice(0, 8)}.`);
    } else {
      await client.query(
        `INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'system_admin') ON CONFLICT DO NOTHING`,
        [target.id],
      );
      console.log(`Granted system_admin to ${target.username ?? target.id.slice(0, 8)}.`);
    }

    const rolesRes = await client.query(
      `SELECT COALESCE(p.username::text, left(ur.user_id::text, 8)) AS label, p.account_status::text AS status, ur.role::text AS role
       FROM public.user_roles ur
       JOIN public.profiles p ON p.id = ur.user_id
       ORDER BY ur.created_at ASC`,
    );
    console.log("Current admin roles:", JSON.stringify(rolesRes.rows));
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("grant-admin failed:", err instanceof Error ? err.message : "unknown error");
  process.exit(1);
});
