# Supabase Integration Specification

**Contents:** [1 Integration architecture](#1-integration-architecture) · [2 Project identity & environment configuration](#2-project-identity-and-environment-configuration) · [3 Authentication & session flows](#3-authentication-and-session-flows) · [4 PostgreSQL schema, migrations & RLS enforcement](#4-postgresql-schema-migrations-and-rls-enforcement) · [5 Pre-development setup & missing inputs checklist](#5-pre-development-setup-and-missing-inputs-checklist) · [6 Storage & Realtime configuration](#6-storage-and-realtime-configuration) · [7 SDK client rules across Web, Worker & Graph Service](#7-sdk-client-rules-across-web-worker-and-graph-service) · [8 Local CLI workflow & verification](#8-local-cli-workflow-and-verification)

## 1. Integration architecture

Supabase provides the managed backend data and identity plane for GitUni Phase 1 (`A-01`, `TD-01`), replacing a standalone self-hosted PostgreSQL + Prisma setup (`OQ-01`):

| Supabase service | Role in GitUni Phase 1 | Modules served |
|---|---|---|
| **Supabase Auth** | Email/password sign-up & sign-in, email verification, password recovery, GitHub OAuth sign-in provider, JWT issuance & refresh rotation (`@supabase/ssr`) | Module 1 (`FR1.1–FR1.7`) |
| **Supabase Postgres (PG 17)** | System of record for profiles, encrypted GitHub connections, repositories, job queue (`SKIP LOCKED`), immutable analysis/graph snapshots, findings, and cached diagram definitions | Modules 1–5 (`SI-3`) |
| **Row Level Security (RLS)** | Authoritative per-row access control enforcing user ownership, public-profile field visibility, disabled-account blocking, and secret-column isolation | All modules (`SEC-1`, `SEC-2`, `SEC-7`) |
| **Supabase Storage** | Private bucket `graph-exports` storing write-once gzipped `gnn_export.json.gz` artifacts (`HO-01`) | Module 4 → Phase 2 M6 |
| **Supabase Realtime** | Postgres Changes channel pushing `analysis_jobs` status/stage/progress updates to the authenticated owner (with 3 s HTTP polling fallback) | Module 2 (`M2-F30`, `UI-6`) |

> **Important distinction (`OQ-03`):** Supabase Auth handles *who the user is in GitUni* (`auth.users`). Repository API access uses a separate, explicitly authorized and AES-256-GCM encrypted token stored in `public.github_connections` so users can connect, upgrade to private-repo scope, or disconnect GitHub (`FR2.3`, `FR2.4`) independently of their login method.

---

## 2. Project identity and environment configuration

- **Supabase Project Reference:** `uezfaiondgwlhirwotao`
- **Project API URL:** `https://uezfaiondgwlhirwotao.supabase.co`
- **Dashboard URL:** `https://supabase.com/dashboard/project/uezfaiondgwlhirwotao`
- **Key hygiene rule (`SECR-15`, `SECURITY §7.9`):** Neither publishable keys nor secret keys are ever pasted into Markdown documentation or committed to git. `.env.local` (git-ignored) holds local values; `.env.example` (committed) documents variable names only.

| Variable | Exposure | Used by | Purpose |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Public (browser + server) | `apps/web`, `graph-service` (JWKS URL) | Project HTTPS endpoint (already written to `.env.local`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public (browser + server) | `apps/web` (`@supabase/ssr`) | Anon/publishable key; safe in browser **only** because every table forces RLS (already written to `.env.local`) |
| `SUPABASE_SECRET_KEY` | **SERVER ONLY** | `services/worker`, server-only admin tasks | Service-role/secret key for job queue claiming and atomic snapshot persistence; never imported in `apps/web` client bundles |
| `SUPABASE_DB_URL` | **SERVER ONLY** | `supabase` CLI, `services/worker` (pooled/direct transaction) | Direct/Supavisor Postgres connection string for migrations and single-transaction snapshot writes |
| `GITHUB_OAUTH_CLIENT_ID` / `SECRET` | Secret is **SERVER ONLY** | `apps/web` OAuth connect routes, Supabase Auth GitHub provider | GitHub OAuth App credentials |
| `GITHUB_TOKEN_ENC_KEY` | **SERVER ONLY** | `apps/web` route handlers, `services/worker` | 32-byte base64 key for AES-256-GCM encryption of `github_connections.access_token_enc` |
| `GRAPH_SERVICE_URL` / `SHARED_SECRET` | **SERVER ONLY** | `apps/web`, `services/worker`, `services/graph-service` | Internal service communication over Docker network |

---

## 3. Authentication and session flows

1. **Cookie-based SSR sessions (`@supabase/ssr`):**
   - Browser client (`createBrowserClient`) and Server Component / Route Handler client (`createServerClient`) read and refresh session cookies through Next.js 16 `apps/web/proxy.ts`.
   - **Mandatory verification rule (`RL-AUTH-08`):** Server actions, route handlers, and RSC loaders **always** call `await supabase.auth.getUser()` (which validates the JWT with Supabase Auth), never `getSession()`, before trusting identity.
2. **Supabase Auth project settings (`T-M0-02`):**
   - **Email provider:** Confirm email = **ON**; Secure email change = **ON**; Minimum password length = **10** (app also enforces letter + digit, ≤ 72 bytes per `RL-AUTH-02`).
   - **JWT & Sessions:** Access token expiry = `3600 s` (1 h); Refresh token rotation = **ON**; Reuse interval = `10 s`; Session inactivity timeout = `7 days` (`RL-AUTH-09`).
   - **Redirect URLs allow-list:** `http://localhost:3000/auth/callback`, `http://localhost:3000/reset-password`, plus deployed HTTPS domain.
   - **GitHub Auth provider:** Enabled for one-click `"Continue with GitHub"` (`FR1.3`, `ER-01`) with scopes `read:user user:email`.
3. **New-user profile provisioning (`DATABASE_SCHEMA §2`):**
   - `AFTER INSERT ON auth.users` trigger `public.handle_new_user()` (`SECURITY DEFINER SET search_path = ''`) inserts `public.profiles(id, category)` validating `raw_user_meta_data->>'category'` strictly against `('student','developer','recruiter')` (defaulting to `NULL` so GitHub sign-ups complete category selection in `/onboarding/category`). It never reads admin roles or `account_status` from metadata (`SECR-08`).

---

## 4. PostgreSQL schema, migrations and RLS enforcement

1. **Migration discipline (`supabase/migrations/`):**
   - Every schema, enum, index, view, RPC, trigger, and RLS policy change is authored as a timestamped SQL migration (`YYYYMMDDHHMMSS_<name>.sql`) and mirrored into [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md). Manual ad-hoc Dashboard table edits are forbidden.
   - After every migration, run `supabase gen types typescript` into `packages/contracts/src/database.types.ts` so TypeScript queries fail at compile time on schema drift.
2. **RLS defense-in-depth (`DATABASE_SCHEMA §6`):**
   - Every table in `public` executes `ALTER TABLE ... ENABLE ROW LEVEL SECURITY; ALTER TABLE ... FORCE ROW LEVEL SECURITY;`.
   - All policies check `public.current_user_active()` (`EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND account_status = 'active')`), instantly locking out disabled accounts across every table (`RL-AUTH-12`).
   - Sensitive columns (`github_connections.access_token_enc`, `token_iv`, `token_key_version`, and `analysis_jobs.failure_diagnostic`) have `SELECT` privileges explicitly **revoked** from `anon` and `authenticated` roles; clients query `github_connections_public` instead (`SECR-16`, `SECR-28`).
3. **Immutability & queue RPCs:**
   - `claim_next_job(p_worker_id text)` (`SECURITY DEFINER`, executable only by `service_role` / dedicated worker DB role) atomically selects one `pending` job (`FOR UPDATE SKIP LOCKED`), sets `status = 'processing'`, `started_at = now()`, `heartbeat_at = now()`, and returns the payload.
   - `reap_stale_jobs()` resets jobs with `status = 'processing'` and `heartbeat_at < now() - interval '120 seconds'` back to `pending` (`attempt + 1`) up to `attempt = 3`, else marks `failed` (`WORKER_LOST`).
   - `prevent_snapshot_mutation()` trigger blocks `UPDATE` and `DELETE` on `analysis_snapshots`, `file_metrics`, `code_symbols`, `findings`, `schema_*`, `graph_*`, and `diagram_definitions`, except inside `delete_repository_data(p_repo_id uuid)` invoked by the verified repository owner (`RL-STORE-02`).

---

## 5. Pre-development setup and missing inputs checklist

Status of environment inputs for hosted Supabase project `uezfaiondgwlhirwotao` (`PROJECT_OVERVIEW §1.4 IN-03..IN-06`):

- [x] **SUPA-IN-01 (`SUPABASE_SECRET_KEY`):** Provided, verified against Supabase Auth Admin API, and stored locally in git-ignored `.env.local`.
- [x] **SUPA-IN-02 (`SUPABASE_DB_URL`):** Provided, URL-encoded, verified via live SSL + SCRAM-SHA-256 handshake to `db.uezfaiondgwlhirwotao.supabase.co:5432`, and stored in `.env.local`.
- [x] **SUPA-IN-03 (GitHub OAuth Apps — Sign-in & Repo Connect):**
  - **App A (Supabase Auth Sign-in):** Enabled in Supabase Dashboard (`https://uezfaiondgwlhirwotao.supabase.co/auth/v1/callback`).
  - **App B (Repo Connect & Private Access):** Client ID & Secret stored in `.env.local` (ensure its GitHub callback URL is set to `http://localhost:3000/api/github/callback`).
- [x] **SUPA-IN-04 (`GITHUB_TOKEN_ENC_KEY` & `GRAPH_SERVICE_SHARED_SECRET`):** Cryptographically generated (32 random bytes) and stored in `.env.local`.
- [ ] **SUPA-IN-05 (Optional Custom SMTP for hosted testing, `OQ-12`):** Optional — configure custom SMTP (e.g., Resend) in Supabase Dashboard (*Authentication → SMTP Settings*) only if heavy multi-account email testing exceeds Supabase's built-in ~2–4 emails/hr limit.

---

## 6. Storage and Realtime configuration

1. **Storage bucket `graph-exports`:**
   - Created by SQL migration (`insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('graph-exports', 'graph-exports', false, 52428800, array['application/gzip','application/json'])`).
   - Object path convention: `{user_id}/{analysis_snapshot_id}/gnn_export.json.gz`.
   - Storage RLS on `storage.objects`:
     - `SELECT` for `authenticated`: `bucket_id = 'graph-exports' AND (storage.foldername(name))[1] = auth.uid()::text AND public.current_user_active()`.
     - `INSERT`: `service_role` / worker only, `upsert = false` (write-once per `RL-STORE-08`).
     - `UPDATE` / `DELETE`: forbidden except via owner repository deletion routine.
2. **Realtime channel (`M2-F30`):**
   - Table `public.analysis_jobs` added to `supabase_realtime` publication (excluding `failure_diagnostic`, which is kept empty or moved to a joined server-only diagnostic table/column-protected view if Realtime broadcasts full rows — **rule:** store sanitized internal stack diagnostics in `analysis_job_diagnostics` table with zero client policies so Realtime on `analysis_jobs` can never broadcast internal diagnostics!).
   - Client subscribes filtered by `user_id=eq.<uid>` and falls back to `GET /api/repositories/[id]/analyses` polling every 3 s if WebSocket disconnects.

---

## 7. SDK client rules across Web, Worker and Graph Service

| Runtime | Allowed credentials | Mandatory rule |
|---|---|---|
| **Browser (`apps/web` client components)** | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` + user session cookie | Read-only UI subscriptions & safe own-profile reads; all mutations go through validated Next.js Server Actions / Route Handlers |
| **Next.js Server (`apps/web` RSC / Route Handlers)** | Publishable key + user cookie (`@supabase/ssr`) by default; narrow server-only helper for `github_connections` ciphertext read/write **after** `getUser()` succeeds | Enforce `server-only` package import guard on any module reading `SUPABASE_SECRET_KEY` or `GITHUB_TOKEN_ENC_KEY` so Next.js refuses to bundle it for the client |
| **Node Worker (`services/worker`)** | `SUPABASE_DB_URL` (dedicated least-privilege worker DB role + service Storage uploader) | Never exposed to HTTP; claims jobs via `claim_next_job()`, writes complete snapshot + graph in **one** SQL `BEGIN … COMMIT` transaction |
| **Python Graph Service (`services/graph-service`)** | Stateless compute for M4 (no DB access); for M5 diagrams/diffs, verifies forwarded user JWT against `https://uezfaiondgwlhirwotao.supabase.co/auth/v1/.well-known/jwks.json` and queries Postgres/PostgREST **as that user under RLS** | Graph service never holds `SUPABASE_SECRET_KEY` and never writes directly to graph tables |

---

## 8. Local CLI workflow and verification

1. `supabase init` & `supabase link --project-ref uezfaiondgwlhirwotao`.
2. `supabase start` spins up local Postgres 17, GoTrue Auth, Storage, Realtime, and Mailpit (`http://localhost:54324`) for fast offline development and CI.
3. `supabase db reset` applies all migrations cleanly from scratch + `supabase/seed.sql` (seeded universities + default `analysis_configs` v1.0).
4. `supabase test db` runs `supabase/tests/*.sql` (`pgTAP`) verifying every RLS policy, `CHECK` constraint, immutability trigger, and queue function (`TC-SEC-03`).
