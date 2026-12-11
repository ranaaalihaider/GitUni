import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

dotenv.config({ path: path.resolve(".env.local") });
dotenv.config({ path: path.resolve("apps/web/.env.local") });

function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1].trim() : "";
}

const email = (getArg("--email") || process.env.SEED_ADMIN_EMAIL || "").toLowerCase();
const password = getArg("--password") || process.env.SEED_ADMIN_PASSWORD || "";
const displayName = getArg("--name") || process.env.SEED_ADMIN_NAME || "System Administrator";
const requestedUsername = (getArg("--username") || process.env.SEED_ADMIN_USERNAME || "").toLowerCase();
const category = getArg("--category") || "developer";

if (!email || !email.includes("@") || !password) {
  console.error(
    "Usage: node scripts/seed-admin.mjs --email <email> --password <password> [--name <full name>] [--username <handle>]",
  );
  process.exit(1);
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.SUPABASE_DB_URL;

if (!supabaseUrl || !serviceKey || !dbUrl) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, or SUPABASE_DB_URL in .env.local");
  process.exit(1);
}

function sanitizeHandle(raw) {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 24);
  return cleaned.length >= 3 ? cleaned : `admin_${cleaned || "user"}`;
}

async function main() {
  const adminAuth = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const db = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  await db.connect();

  try {
    const existing = await db.query(
      `SELECT id FROM auth.users WHERE lower(email) = $1 LIMIT 1`,
      [email],
    );

    let userId;
    if (existing.rows[0]) {
      userId = existing.rows[0].id;
      const { error } = await adminAuth.auth.admin.updateUserById(userId, {
        password,
        email_confirm: true,
        ban_duration: "none",
        user_metadata: { display_name: displayName },
      });
      if (error) throw new Error(`updateUserById failed: ${error.message}`);
      console.log(`Updated existing Auth user (${userId.slice(0, 8)}).`);
    } else {
      const { data, error } = await adminAuth.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { display_name: displayName },
      });
      if (error || !data.user) throw new Error(`createUser failed: ${error?.message ?? "unknown"}`);
      userId = data.user.id;
      console.log(`Created verified Auth user (${userId.slice(0, 8)}).`);
    }

    const baseHandle = sanitizeHandle(requestedUsername || displayName);
    let handle = baseHandle;
    const collision = await db.query(
      `SELECT id FROM public.profiles WHERE lower(username::text) = $1 AND id <> $2 LIMIT 1`,
      [handle, userId],
    );
    if (collision.rows.length > 0) {
      handle = `${baseHandle.slice(0, 18)}_${userId.slice(0, 4)}`;
    }

    await db.query(
      `INSERT INTO public.profiles (id, username, display_name, category, bio, account_status, onboarding_completed)
       VALUES ($1, $2, $3, $4, $5, 'active', true)
       ON CONFLICT (id) DO UPDATE SET
         username = COALESCE(public.profiles.username, EXCLUDED.username),
         display_name = EXCLUDED.display_name,
         category = COALESCE(public.profiles.category, EXCLUDED.category),
         bio = COALESCE(public.profiles.bio, EXCLUDED.bio),
         account_status = 'active',
         onboarding_completed = true,
         updated_at = now()`,
      [userId, handle, displayName, category, "GitUni System Administrator"],
    );

    await db.query(
      `INSERT INTO public.user_roles (user_id, role)
       VALUES ($1, 'system_admin')
       ON CONFLICT DO NOTHING`,
      [userId],
    );

    const verify = await db.query(
      `SELECT u.id, p.username::text AS username, p.display_name, p.category::text AS category,
              p.account_status::text AS account_status, p.onboarding_completed,
              (u.email_confirmed_at IS NOT NULL) AS email_verified,
              EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = u.id AND ur.role = 'system_admin') AS is_admin
       FROM auth.users u
       JOIN public.profiles p ON p.id = u.id
       WHERE u.id = $1`,
      [userId],
    );

    console.log("Seeded admin profile:", JSON.stringify(verify.rows[0]));
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  console.error("seed-admin failed:", err instanceof Error ? err.message : "unknown error");
  process.exit(1);
});
