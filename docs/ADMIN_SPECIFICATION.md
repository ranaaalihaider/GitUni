# 13. Platform Administration Specification (Module 13)

**Contents:** [13.1 Purpose, scope & SRS mapping](#131-purpose-scope-and-srs-mapping) · [13.2 Design principles](#132-design-principles) · [13.3 Authority model & admin bootstrap](#133-authority-model-and-admin-bootstrap) · [13.4 Architecture & data-access pattern](#134-architecture-and-data-access-pattern) · [13.5 Foundation gaps Module 13 must close](#135-foundation-gaps-module-13-must-close) · [13.6 Data model (migration)](#136-data-model-migration-202612110001) · [13.7 RPC contracts](#137-rpc-contracts) · [13.8 Web routes & API map](#138-web-routes-and-api-map) · [13.9 FE-1 User accounts](#139-fe-1--registered-user-accounts-and-statuses) · [13.10 FE-2 Enable/disable & audit](#1310-fe-2--enabledisable-accounts-and-audit-trail) · [13.11 FE-3 Job monitoring](#1311-fe-3--analysis-job-monitoring) · [13.12 FE-4 Failure inspection](#1312-fe-4--failure-inspection-without-sensitive-data) · [13.13 UI specification](#1313-ui-specification) · [13.14 Security & threat model](#1314-security-and-threat-model) · [13.15 Edge cases](#1315-edge-cases) · [13.16 Implementation order & file map](#1316-implementation-order-and-file-map) · [13.17 Performance targets](#1317-module-specific-performance-targets)

> **Status:** specification complete, **implementation not started**. Coding is gated by `G13-approval` ([MODULE_13.md §2](modules/MODULE_13.md)). Every default below is the recommended choice; approving the gate = approving all defaults.

## 13.1 Purpose, scope and SRS mapping

Give an authorized **System Administrator** a restricted operational panel to (1) see registered accounts and their status, (2) enable/disable accounts with a permanent audit trail, (3) monitor repository-analysis jobs, and (4) inspect failed-job diagnostics **without ever exposing credentials, tokens, private source code or other sensitive data**.

| SRS item | Statement (verbatim intent) | Realised by |
|---|---|---|
| `FE-1` / `FR13.1` / `ER-25` | View registered user accounts and current account statuses. BR: only users with administrative permissions. | §13.9, `admin_list_users`, `admin_get_user`, `/admin/users` |
| `FE-2` / `FR13.2` / `ER-26` | Enable or disable accounts; actions restricted to administrators and recorded for auditing. | §13.10, `admin_set_account_status`, `admin_audit_log`, `/admin/audit` |
| `FE-3` / `FR13.3` / `ER-27` | Monitor repository analysis jobs and current processing status. BR: administrators access **only operational information required for monitoring**. | §13.11, `admin_list_jobs`, `admin_job_summary`, `/admin/jobs` |
| `FE-4` / `FR13.4` / `ER-28` | Inspect recorded errors/failure details of unsuccessful jobs **without exposing credentials, access tokens or private repository source code**. | §13.12, `admin_get_job`, sanitized `job_diagnostic/1`, `/admin/jobs/[id]` |
| `BO-10` | Secure administration with accountability and protection of sensitive information. | whole module |
| `SEC-1`, `SEC-2`, `SEC-3`, `SEC-4` (reused) | Access control, profile authz, no secrets in errors/exports, session validation. | §13.14, `TC-M13-*`, `TC-SEC-07..09` |
| Use-case figure 2.1 | Actor *System Administrator*: "Monitor and Manage Analysis Jobs", "Manage Users". | **Interpretation (OQ-17):** FE-3/FR13.3 say *monitor and view*; Phase 1 therefore treats jobs as **read-only** (no cancel/retry/delete by admins). |

**Out of scope (documented so nobody builds it by accident):** admin grants/revokes of the admin role from the UI; deleting accounts; impersonation ("log in as user"); viewing any user's analysis results, snapshots, findings, secret-scan previews, diagrams, profiles' free-text (bio/skills/website), GitHub tokens, or source; editing profile data; cancelling/retrying/re-queuing jobs; mass actions; admin notifications/e-mail; MFA enrolment (recommended, see OQ-21).

## 13.2 Design principles

| ID | Principle |
|---|---|
| `A1` | **Admin ≠ super-reader.** The admin sees *operations metadata* (who, when, status, error codes) — never user content or analysis output. FR13.3 BR ("only operational information required for monitoring") is a hard filter, not a UI choice. |
| `A2` | **Server decides, database enforces.** Authority is re-checked inside every `admin_*` RPC via `public.is_admin()`; UI/route checks are convenience layers only. |
| `A3` | **Allow-list everything.** Admin responses are built from explicit column lists (RPC `jsonb_build_object`) and validated DTO schemas; `SELECT *` is forbidden in admin code. |
| `A4` | **No action without an audit row, no audit row without the action.** Mutations and sensitive reads write exactly one audit record **in the same transaction**; audit failure aborts the action. |
| `A5` | **Fail closed on sensitive content.** Diagnostics are sanitized when written (worker) *and* re-scanned when read (web). A hit hides the field, never the page, and is itself audited. |
| `A6` | **No new broad privileges.** No admin RLS policies on user tables; no admin service-key reads. Existing owner-only RLS (SEC-1) is untouched. |
| `A7` | **Reversible by design.** Disable/enable are symmetric; nothing is deleted; every state change is explained by a reason code + text. |
| `A8` | **Honest data.** Metrics shown are computed from real rows (no mock data). Inferred values (e.g. worker liveness) are labelled *inferred* (`UI-10`). |

## 13.3 Authority model and admin bootstrap

- **Who is an admin?** A row in `public.user_roles (user_id, role='system_admin')` **and** `profiles.account_status = 'active'` — exactly what `public.is_admin()` already evaluates (migration `202612090001`). Evaluated per request; never cached, never read from JWT claims, cookies, `user_metadata` or request input (`SECR-08`, `SECR-40`).
- **A disabled admin loses admin power immediately** (`is_admin()` requires an active profile).
- **Profile category is independent** (`student|developer|recruiter`): an admin is also an ordinary platform user with their own repos.
- **Bootstrap (no UI, no API):** `node scripts/grant-admin.mjs <email> [--revoke]` using `SUPABASE_DB_URL`:
  1. resolves `auth.users.email` → `profiles.id`; refuses if the user is unverified, has no profile, or is disabled;
  2. `INSERT INTO public.user_roles ... ON CONFLICT DO NOTHING` (grant) or `DELETE` (revoke);
  3. `--revoke` refuses when it would remove the **last active** admin;
  4. prints only the resulting role list (never secrets). The `audit_user_roles_change` DB trigger records the change with `source='sql'` (`SECR-56`).
- **Role changes are never possible through the web app** — there is no endpoint, RPC or form; `user_roles` keeps `REVOKE ALL` from `anon`/`authenticated`.

## 13.4 Architecture and data-access pattern

```mermaid
flowchart LR
  A[Admin browser<br/>/admin/**] -->|session cookie| W[apps/web<br/>RSC + route handlers]
  W -->|1 requireAdmin: getUser + rpc is_admin| S[(Supabase Postgres)]
  W -->|2 rpc admin_* under USER JWT| S
  S -->|SECURITY DEFINER allow-listed jsonb| W
  W -->|3 payload-guard second-pass scan| A
  W -.->|only for ban/unban sync| AU[Supabase Auth Admin API<br/>service key, server-only helper]
  K[services/worker] -->|writes sanitized diagnostics + events| S
```

**Decision `TD-13` — admin data access through `SECURITY DEFINER` RPCs under the caller's JWT.** Alternatives rejected:
- *Admin RLS policies on `profiles`/`analysis_jobs`/…* — a stolen admin JWT could then read whole rows through PostgREST, including future columns; contradicts `A1/A6`.
- *Service-role queries in route handlers* — one missed `requireAdmin()` call exposes every row; the secret key would be in the hot path of every admin page.
- **Chosen:** each `admin_*` function (a) calls `admin_assert()` first, (b) returns a curated `jsonb`, (c) is `REVOKE`d from `PUBLIC/anon`, `GRANT EXECUTE` to `authenticated` only. A bug in the web layer cannot widen what the database will return, and the service key is needed **only** for the Auth ban/unban sync after a status change.

No Realtime for admin screens (RPCs are not Realtime sources, and `admin_audit_log` / `analysis_job_diagnostics` must never join the `supabase_realtime` publication — `SECR-58`). Live refresh = 5 s visibility-aware polling (`RL-ADM-19`).

## 13.5 Foundation gaps Module 13 must close

Found by reading the Phase 1 code on 2026-12-11. These are **prerequisites**, scheduled as tasks in [MODULE_13.md](modules/MODULE_13.md).

| # | Gap in current code | Why it matters for M13 | Fix (task) |
|---|---|---|---|
| G-1 | `services/worker/src/index.ts → failJob()` updates `analysis_jobs` only; **`analysis_job_diagnostics` is never written** and only `info` events are logged (`logJobEvent`). | FE-4 would show nothing. | Worker diagnostic writer (`T-M13-05`, F33). |
| G-2 | `processClaimedJob` logs `err.message` with raw `console.error` (no redaction). | Tokens/paths could reach worker logs. | Route through `redactSensitiveText` / sanitizer (`T-M13-05`). |
| G-3 | `claim_next_job()` ignores `profiles.account_status`. | A disabled user's pending jobs would still run. | Migration: claim skips disabled owners (`T-M13-04`, F18). |
| G-4 | `reap_stale_jobs()` fails jobs as `WORKER_LOST` with no diagnostic row. | Admin sees an empty detail for the commonest failure. | Insert minimal diagnostic in the reaper (`T-M13-04`). |
| G-5 | `auth_event_type` enum has no admin event. | Cannot record `admin_access_denied`. | `ALTER TYPE … ADD VALUE 'admin_access_denied'` (`T-M13-01`, F39). |
| G-6 | `getVerifiedUser()` does not check `account_status` (RLS blocks data; only `/api/auth/session-check` checks). | Admin routes must not rely on it. | Admin guard uses `is_admin()` RPC (includes active check) (`T-M13-06`). |
| G-7 | `/account-disabled` copy says "Contact your administrator". | Fine; keep generic, never show the admin's reason. | No change; test it (`TC-M13-E-01`). |
| G-8 | No `/admin` in `proxy.ts` `PROTECTED_PREFIXES`. | Unauthenticated users would reach the layout. | Add `/admin` (`T-M13-06`). |

## 13.6 Data model (migration `202612110001`)

File: `supabase/migrations/202612110001_module13_platform_admin.sql` (idempotent style like earlier migrations: `CREATE … IF NOT EXISTS`, `DO $$ … duplicate_object`). Mirror into [DATABASE_SCHEMA.md §14](DATABASE_SCHEMA.md) and regenerate `packages/contracts` types.

### 13.6.1 `admin_audit_log` (append-only, tamper-evident)

| Column | Type | Rules |
|---|---|---|
| `id` | uuid PK default `gen_random_uuid()` | |
| `seq` | bigint `GENERATED ALWAYS AS IDENTITY` unique | strict ordering for the hash chain and pagination |
| `created_at` | timestamptz default `now()` | |
| `source` | text `CHECK IN ('admin_ui','sql','system')` | `sql` = role trigger / script; `system` = guard events |
| `actor_user_id` | uuid null | **no FK** (audit must survive account deletion and FK `SET NULL` would be an `UPDATE`) |
| `actor_label` | text | username snapshot at action time |
| `action` | enum `admin_action` | `user_disabled`, `user_enabled`, `user_email_revealed`, `job_diagnostic_viewed`, `diagnostic_guard_triggered`, `audit_exported`, `admin_role_granted`, `admin_role_revoked`, `auth_sync_retried` |
| `target_type` | text `CHECK IN ('user','job','role','audit')` | |
| `target_user_id` | uuid null | no FK (same reason) |
| `target_id` | text null | job id etc. |
| `target_label` | text null | username / `repo-short · job-short` snapshot (private repo names masked, `RL-ADM-05`) |
| `reason_code` | text null | catalogue `RL-ADM-06` |
| `reason_text` | text null `CHECK (char_length ≤ 500)` | trimmed, control characters stripped |
| `before_state`, `after_state` | jsonb default `{}` | allow-listed keys only (e.g. `{"account_status":"active"}`) |
| `request_id`, `ip_hash`, `user_agent_family` | text null | informational context from the route (`ip_hash` = salted SHA-256 like `auth_events`; never raw IP) |
| `meta` | jsonb default `{}` | e.g. `{"cancelled_jobs":2,"auth_sync":"ok"}` |
| `prev_hash`, `row_hash` | text | `row_hash = sha256(prev_hash ‖ canonical_json(row without hashes))`, computed in a `BEFORE INSERT` trigger under `pg_advisory_xact_lock(hashtext('admin_audit_chain'))` |

Controls: `ENABLE`+`FORCE ROW LEVEL SECURITY`; `REVOKE ALL … FROM anon, authenticated` (admins read it **only** through `admin_list_audit`); trigger `BEFORE UPDATE OR DELETE` and statement trigger `BEFORE TRUNCATE` → `RAISE EXCEPTION 'admin_audit_log is append-only'` (no maintenance bypass). Indexes: `(created_at DESC, seq DESC)`, `(target_user_id, created_at DESC)`, `(actor_user_id, created_at DESC)`, `(action, created_at DESC)`.

Helper `public._admin_audit_write(...)` (`SECURITY DEFINER`, `REVOKE ALL FROM PUBLIC, anon, authenticated`) is the only inserter; called by RPCs and the role trigger.

### 13.6.2 Triggers and function changes

| Object | Change |
|---|---|
| `audit_user_roles_change()` + trigger `AFTER INSERT OR DELETE ON public.user_roles` | writes `admin_role_granted/revoked`, `source='sql'`, `actor_label = 'sql:'||current_user`, `target_user_id`. |
| `claim_next_job()` | `WHERE j.status='pending' AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=j.user_id AND p.account_status='active') … FOR UPDATE OF j SKIP LOCKED` (closes G-3). |
| `reap_stale_jobs()` | when failing a job as `WORKER_LOST`, `INSERT INTO analysis_job_diagnostics … ON CONFLICT DO NOTHING` with `{schema:'job_diagnostic/1', failure_code:'WORKER_LOST', stage, attempt, retriable:true}` (closes G-4). |
| `auth_event_type` | `ADD VALUE IF NOT EXISTS 'admin_access_denied'` (G-5). |
| Indexes | `analysis_jobs (created_at DESC, id)`, `(status, finished_at DESC)`, `(failure_code) WHERE status='failed'`, `(user_id, created_at DESC)` exists; `profiles (created_at DESC, id)`, `(account_status, created_at DESC)`. |

New failure code **`ACCOUNT_DISABLED`** (pending jobs cancelled by an account disable) joins the catalogue in [SYSTEM_DESIGN §3.5](SYSTEM_DESIGN.md).

### 13.6.3 Config (`packages/config/admin.yaml`, hashed like other configs)

```yaml
version: 1.0.0
pagination: { default: 25, max: 100 }
jobs:
  stale_heartbeat_seconds: 120      # = reaper threshold
  stuck_processing_minutes: 15      # = worker per-job timeout
  pending_backlog_minutes: 10
  poll_seconds: 5
audit: { csv_max_rows: 10000, diagnostic_view_dedupe_minutes: 10 }
rate_limit: { admin_api_per_minute: 60, mutation_per_minute: 10, reveal_email_per_minute: 5 }
reason_codes: [policy_violation, abuse_or_spam, security_concern, user_request,
               inactive_cleanup, reinstated_after_review, error_correction, other]
```

## 13.7 RPC contracts

All: `LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''`, schema-qualified names only, no dynamic SQL built from input (sort keys via `CASE` allow-list), first statement `PERFORM public.admin_assert();`, `REVOKE ALL … FROM PUBLIC, anon; GRANT EXECUTE … TO authenticated`. Return `jsonb`. `p_ctx jsonb` = `{request_id, ip_hash, ua_family}` supplied by the route (informational only; **actor is always `auth.uid()`**).

| Function | Params (besides `p_ctx` where it writes audit) | Returns (all keys allow-listed) | Audit |
|---|---|---|---|
| `admin_assert()` | — | void; raises `42501 ADMIN_FORBIDDEN` unless `is_admin()` | no |
| `admin_user_stats()` | — | `{total, active, disabled, unverified, onboarding_incomplete, admins, by_category:{student,developer,recruiter,none}, new_7d, new_30d, github_active}` | no |
| `admin_list_users` | `p_search text, p_status text, p_category text, p_admin bool, p_verified bool, p_github text, p_sort text, p_dir text, p_page int, p_page_size int` | `{items:[UserListItem], page, page_size, total}` | no |
| `admin_get_user` | `p_user_id uuid` | `UserDetail` (see below) | no |
| `admin_reveal_user_email` | `p_user_id uuid, p_ctx jsonb` | `{email}` | **yes** `user_email_revealed` (always) |
| `admin_set_account_status` | `p_target uuid, p_new_status account_status, p_reason_code text, p_reason_text text, p_ctx jsonb` | `{changed, previous, current, cancelled_jobs, audit_id}` | **yes** `user_disabled/enabled` |
| `admin_job_summary` | `p_window_hours int default 24, p_stale_seconds int, p_stuck_minutes int, p_backlog_minutes int` | `JobSummary` | no |
| `admin_list_jobs` | `p_status, p_stage, p_trigger, p_failure_code, p_user text, p_repo text, p_from timestamptz, p_to timestamptz, p_flag text('stale'\|'stuck'), p_sort, p_dir, p_page, p_page_size, p_stale_seconds, p_stuck_minutes` | `{items:[JobListItem], page, page_size, total}` | no |
| `admin_get_job` | `p_job_id uuid, p_ctx jsonb` | `JobDetail` | **yes** `job_diagnostic_viewed` (dedupe 10 min per actor+job) |
| `admin_failure_breakdown` | `p_days int default 7` | `{by_code:[{code,count,retriable}], by_stage:[…], by_day:[{day,failed,completed}]}` | no |
| `admin_list_audit` | `p_action, p_actor uuid, p_target_user uuid, p_from, p_to, p_page, p_page_size` | `{items:[AuditItem], page, page_size, total}` | no |
| `admin_export_audit` | same filters + `p_limit int ≤ csv_max_rows`, `p_ctx` | `{rows:[AuditItem]}` | **yes** `audit_exported` |
| `admin_verify_audit_chain` | — | `{ok, checked, first_bad_seq}` | no |

**Error mapping** (RPC raises `MESSAGE` = code; route maps to HTTP):

| Code | SQLSTATE | HTTP | Meaning |
|---|---|---|---|
| `ADMIN_FORBIDDEN` | `42501` | 403 | caller is not an active admin |
| `ADMIN_TARGET_NOT_FOUND` | `P0001` | 404 | no such profile/job |
| `ADMIN_SELF_ACTION_FORBIDDEN` | `P0001` | 409 | admin targeted themselves |
| `ADMIN_TARGET_PROTECTED` | `P0001` | 409 | target holds `system_admin` |
| `ADMIN_REASON_REQUIRED` / `ADMIN_REASON_INVALID` | `P0001` | 422 | missing/invalid reason code or text |
| `ADMIN_INVALID_FILTER` | `P0001` | 422 | unknown enum/sort/page-size out of range |
| anything else | — | 500 `INTERNAL_ERROR` + request id | never leaks SQL text (`SECR-26`) |

### DTOs (also Zod schemas in `packages/contracts/src/admin.ts`)

```ts
UserListItem   = { id, username|null, display_name|null, category|null, account_status,
                   status_changed_at|null, is_admin, email_masked, email_verified, onboarding_completed,
                   github_status: 'active'|'revoked'|'disconnected'|'error'|'none',
                   private_access_granted, created_at, last_sign_in_at|null,
                   repo_count, jobs_total, jobs_failed_30d }
UserDetail     = UserListItem & { recent_auth_events: [{event, created_at, user_agent_family}] (≤ 20),
                   job_counts: {pending, processing, completed, failed},
                   admin_actions: [AuditItem] (≤ 20 latest targeting this user) }
JobListItem    = { id, status, stage, progress, trigger, attempt, branch, commit_short,
                   repo: { id_short, label, is_private }, user: { id, username|null },
                   queued_at, started_at|null, finished_at|null, queue_wait_ms|null, duration_ms|null,
                   worker_short|null, heartbeat_age_s|null, is_stale, is_stuck,
                   is_retriable, failure_code|null, failure_message|null }
JobDetail      = JobListItem & { parent_job_id|null, retry_chain: uuid[], stage_timings,
                   snapshot_persisted: boolean, events: [{ts, stage, level, code|null, message, data}],
                   diagnostic: JobDiagnosticV1 | null, diagnostic_status: 'present'|'missing_legacy'|'guard_filtered' }
AuditItem      = { id, seq, created_at, source, actor_label, action, target_type, target_label,
                   reason_code|null, reason_text|null, before_state, after_state, meta }
```
`email_masked` = first 2 chars of the local part + `***@` + full domain (`al***@gmail.com`). `commit_short` = 7 chars. `repo.label` obeys `RL-ADM-05`. **Never present in any DTO:** email (except reveal), `bio/skills/headline/location/website`, avatar URL, IP/hash values, tokens/ciphertext/IV, `github_login`, `repositories.html_url/description`, `options`, `validation_details`, source text, snapshot/finding/graph/diagram/secret-scan data.

## 13.8 Web routes and API map

All routes `export const dynamic = "force-dynamic"`, `robots: noindex`, responses `Cache-Control: no-store`. `proxy.ts` adds `/admin` to `PROTECTED_PREFIXES` (authentication only); authorization is `requireAdmin()` in `(app)/admin/layout.tsx` and **in every route handler**. Non-admin page access → `notFound()` (404, no existence leak); non-admin API → `403 {code:"ADMIN_FORBIDDEN"}` and an `admin_access_denied` auth event (F39).

| Route | Purpose | Data source |
|---|---|---|
| `/admin` | Overview: user KPIs, queue health, last failures, last 10 audit rows | `admin_user_stats`, `admin_job_summary`, `admin_list_jobs(status=failed, size 5)`, `admin_list_audit(size 10)` |
| `/admin/users` (+ `?user=<id>` drawer) | FE-1 list, filters, detail drawer, enable/disable modal | `admin_list_users`, `admin_get_user` |
| `/admin/jobs` | FE-3 monitor with filters + live poll | `admin_list_jobs`, `admin_job_summary` |
| `/admin/jobs/[id]` | FE-4 timeline + sanitized diagnostic | `admin_get_job` |
| `/admin/audit` | FE-2 audit viewer + CSV export + chain verify | `admin_list_audit`, `admin_verify_audit_chain` |

| API (JSON, Zod-validated, same-origin, rate limited) | Method | Body / query | Notes |
|---|---|---|---|
| `/api/admin/users` | GET | filters + paging | wraps `admin_list_users` |
| `/api/admin/users/stats` | GET | — | |
| `/api/admin/users/[id]` | GET | — | |
| `/api/admin/users/[id]/reveal-email` | POST | `{}` | audited; 5/min |
| `/api/admin/users/[id]/status` | POST | `{status:'active'\|'disabled', reasonCode, reasonText}` | RPC → then Auth ban sync (`RL-ADM-09`); returns `{changed, authSync:'ok'\|'failed'}` |
| `/api/admin/users/[id]/auth-sync` | POST | `{}` | re-run ban/unban for current DB status; audited `auth_sync_retried` |
| `/api/admin/jobs` | GET | filters + paging | polling target |
| `/api/admin/jobs/summary` | GET | `windowHours` | polling target (5 s) |
| `/api/admin/jobs/failures` | GET | `days` | analytics (F36) |
| `/api/admin/jobs/[id]` | GET | — | passes through payload guard (§13.12.4) |
| `/api/admin/audit` | GET | filters + paging | |
| `/api/admin/audit/export` | GET | filters, `format=csv` | audited, CSV-injection safe |
| `/api/admin/audit/verify` | GET | — | chain verification |

Safe error body: `{code, message, requestId}` using the central catalogue (`SECR-26`); never SQL text, stack, tokens.

## 13.9 FE-1 — registered user accounts and statuses

**List (`/admin/users`)** — server-side pagination (25 default, 100 max), sort by `created_at` (default desc), `last_sign_in_at`, `username`, `jobs_failed_30d`.

| Column | Source | Notes |
|---|---|---|
| User | `username`, `display_name` | plain text rendering only (XSS, `SECR-47`) |
| Category | `profiles.category` | `student/developer/recruiter/—` |
| **Status** | `profiles.account_status` | badge **Active** (emerald) / **Disabled** (crimson) + secondary chips: *Unverified email* (`auth.users.email_confirmed_at IS NULL`), *Onboarding incomplete*, *Admin* (`user_roles`) — satisfies "current account statuses" without inventing statuses |
| Email | masked | reveal in drawer |
| GitHub | `github_connections.status` + `private_access_granted` | status only, never token/login |
| Joined / Last sign-in | `profiles.created_at` / `auth.users.last_sign_in_at` | |
| Repos / Jobs / Failed 30 d | counts | operational only |

Filters: free-text search (username/display-name prefix, case-insensitive; **exact** e-mail match allowed — typed e-mail is compared server-side, never echoed), status, category, admin, verified, GitHub status. `RL-ADM-04`: search by e-mail never returns the matched address unmasked.

**Detail drawer** (`?user=`): identity block (ids, username, category, status + *status since* derived from latest `user_disabled/enabled` audit row), counters, GitHub status, last ≤ 20 `auth_events` (event, time, UA family — **no IP/hash**), job counters by status, last ≤ 20 admin actions targeting this user, and actions: *Reveal email* (audited), *Disable/Enable account*.

**Stats strip** (F11): total · active · disabled · unverified · admins · new 7 d / 30 d · by category.

## 13.10 FE-2 — enable/disable accounts and audit trail

### 13.10.1 Flow

```mermaid
sequenceDiagram
  participant A as Admin UI
  participant R as POST /api/admin/users/[id]/status
  participant D as admin_set_account_status (1 txn)
  participant X as Supabase Auth Admin API
  A->>A: Modal: reason code + text + type username to confirm
  A->>R: {status, reasonCode, reasonText}
  R->>R: requireAdmin · Zod · rate-limit · same-origin
  R->>D: rpc (user JWT)
  D->>D: admin_assert · lock profile row FOR UPDATE
  D->>D: guards (self / admin target / not found / same status)
  D->>D: UPDATE profiles.account_status
  D->>D: disable ⇒ fail pending jobs (ACCOUNT_DISABLED, retriable)
  D->>D: INSERT admin_audit_log (hash-chained)
  D-->>R: {changed, cancelled_jobs, audit_id}
  R->>X: updateUserById(ban_duration '876000h' | 'none')
  X-->>R: ok / error
  R-->>A: {changed, authSync}
  Note over A,R: authSync=failed ⇒ banner + "Retry sync" (audited), DB state stays authoritative
```

### 13.10.2 Effects (disable) — layered containment

| Layer | Effect | Latency |
|---|---|---|
| RLS (`current_user_active()`) | all of the user's table access returns 0 rows | immediate |
| `proxy.ts` (`get_my_account_status`) | every page request redirects to `/account-disabled` | immediate (next request) |
| Auth ban (`ban_duration`) | blocks new sign-ins and token refresh | after post-commit sync |
| Queue | pending jobs → `failed/ACCOUNT_DISABLED` (`is_retriable=true`); `claim_next_job()` skips disabled owners; **processing jobs finish but results stay hidden** (RLS) | immediate |
| GitHub connection | untouched (no token handling by admin) | — |
| Sessions | existing access tokens die ≤ 1 h; data access is already blocked | ≤ 1 h |

**Enable:** `account_status='active'`, lift ban, audit row; failed `ACCOUNT_DISABLED` jobs remain failed but `is_retriable=true` so the owner can retry; processing jobs are unaffected.

### 13.10.3 Guardrails (`RL-ADM-06`, `SECR-51`)

1. Reason **code** (catalogue) and **text** (10–500 chars after trim) are mandatory for both directions.
2. Typed confirmation (target username) in the UI; server re-validates everything.
3. An admin cannot act on **themselves** (`ADMIN_SELF_ACTION_FORBIDDEN`).
4. An account that holds `system_admin` **cannot be disabled via the app** (`ADMIN_TARGET_PROTECTED`): revoke the role with `grant-admin.mjs --revoke` first → eliminates admin-lockout and admin-vs-admin abuse.
5. Same-status request = idempotent no-op (`changed:false`, **no** audit row).
6. Row lock (`FOR UPDATE`) serialises concurrent admins; the second sees `changed:false`.
7. Mutation rate limit 10/min/admin.
8. The disabled user's page shows only the generic message — **never** the reason or the admin identity (privacy, `OQ-19`).

### 13.10.4 Audit coverage (`RL-ADM-10..12`)

| Action | Trigger | Dedupe |
|---|---|---|
| `user_disabled` / `user_enabled` | status RPC | none |
| `user_email_revealed` | reveal RPC | none (every reveal logged) |
| `job_diagnostic_viewed` | `admin_get_job` | same admin+job within 10 min |
| `diagnostic_guard_triggered` | read-time guard fired (`source='system'`) | none |
| `auth_sync_retried` | manual retry | none |
| `audit_exported` | CSV export | none |
| `admin_role_granted/revoked` | `user_roles` trigger | none |

**Viewer (`/admin/audit`):** filters (action, actor, target user, date range), newest first, row expand shows reason + before/after JSON, **Verify chain** button (calls `admin_verify_audit_chain`, shows ✔ checked N or first bad `seq`), **Export CSV** (≤ 10 000 rows; cells starting with `= + - @ \t \r` are prefixed with `'`; filename `gituni-audit-<UTC>.csv`; audited).

## 13.11 FE-3 — analysis job monitoring

**Definitions (`RL-ADM-13`, thresholds in `admin.yaml`):**

| Term | Definition |
|---|---|
| `queue_wait_ms` | `started_at − queued_at` (or `now − queued_at` while pending) |
| `duration_ms` | `finished_at − started_at` (or `now − started_at` while processing) |
| `heartbeat_age_s` | `now − heartbeat_at` for `processing` |
| **stale** | `status='processing' AND heartbeat_age_s > 120` (identical to the reaper threshold) |
| **stuck** | `processing AND duration > 15 min` **or** `pending AND queue_wait > 10 min` |
| failure rate (window) | `failed / (completed + failed)` over `finished_at` in window |
| duration p50/p90 | `percentile_cont` over completed jobs in window |

**`JobSummary`:** `{window_hours, counts:{pending,processing,completed,failed}, oldest_pending_age_s, stale_count, stuck_count, failed_window, completed_window, failure_rate, duration_p50_ms, duration_p90_ms, retriable_failed, worker_lost_window, workers_inferred:[{worker_short,last_heartbeat_age_s,jobs}], health}`.

**Health banner (`health`):** `healthy` (no stale, oldest pending ≤ 2 min) · `degraded` (any stale **or** oldest pending > 10 min **or** failure_rate > 30 % over ≥ 10 jobs) · `down` (pending > 0 **and** no worker heartbeat/claim in 120 s). *Worker liveness is **inferred** from `heartbeat_at`/`started_at` of jobs (there is no worker table in Phase 1) and is labelled "inferred"* (`A8`, `OQ-20`).

**List (`/admin/jobs`):** columns = status badge (reuse `JobStatusBadge`: pending/processing+stage/completed/failed), job id (short, copy), repository label, branch@commit7, user, trigger, attempt `n/3`, stage + progress bar, queued/started/finished (relative + tooltip UTC), queue wait, duration, worker (short), heartbeat age, flags (*Stale*, *Stuck*, *Retriable*), failure code. Filters/sort per §13.7. Row click → `/admin/jobs/[id]`. Polling `RL-ADM-19`. Read-only.

**Privacy filter (`RL-ADM-05`):** public repo → `owner/name`; **private repo → `private · <first 8 of repo uuid>`** (owner login and name hidden); `html_url`, description, size never returned. Admin can still correlate jobs by repository id.

## 13.12 FE-4 — failure inspection without sensitive data

### 13.12.1 What the admin may see for a failed job

Failure code · user-safe message (`analysis_jobs.failure_message`) · stage · retriable flag · attempt/max · timestamps & stage timings · **lifecycle timeline** (`analysis_job_events`, all levels, allow-listed `data`) · **sanitized diagnostic** (`job_diagnostic/1`) · retry lineage (`parent_job_id`, children). For legacy failures that predate the writer: `diagnostic_status='missing_legacy'` with the safe message only.

### 13.12.2 Diagnostic contract `job_diagnostic/1` (stored in `analysis_job_diagnostics.diagnostic`)

```jsonc
{
  "schema": "job_diagnostic/1",
  "failure_code": "GITHUB_RATE_LIMITED",        // required, ^[A-Z0-9_]{3,60}$
  "stage": "retrieving",                         // required, allow-list of pipeline stages
  "error_class": "RetrievalError",               // allow-list: RetrievalError|StaticAnalysisError|GraphIntegrityError|PersistError|TimeoutError|UnknownError
  "retriable": true, "attempt": 2, "max_attempts": 3,
  "occurred_at": "2026-12-11T03:51:20.123Z",
  "worker": { "id": "worker-7f3a", "extractor_version": "1.0.0" },
  "http": { "status": 403, "host": "api.github.com", "request_id": "ABCD:1234",
            "rate_limit": { "remaining": 0, "reset_at": "2026-12-11T04:00:00Z" } },   // only for GitHub errors
  "counts": { "files_discovered": 412, "files_extracted": 380, "files_skipped": 32,
              "parse_failures": 0, "bytes_downloaded": 18211234 },
  "failing_file": { "path": "src/app/page.tsx", "line": 42 },   // relative POSIX path + line only
  "limits": { "name": "ARCHIVE_TOO_LARGE", "limit": 157286400, "observed": 201326592 },
  "timings_ms": { "retrieving": 5231 },
  "message": "Short technical message, redacted, ≤ 500 chars",
  "stack": ["services/worker/src/retrieval/archive.ts:88 downloadArchive"],   // ≤ 12 frames, GitUni-owned paths only
  "redaction": { "rules_hit": 2, "guard_hit": false, "truncated": false }
}
```
Constraints: serialized ≤ 8 KB; unknown keys dropped; strings control-char-stripped; `path` normalized (`RL-ADM-15` step 2); `stack` frames must match `^(services|packages|apps)/`; no `node_modules` frames; no values from user source code.

### 13.12.3 Write-time sanitizer (worker) — `services/worker/src/diagnostics/`

`recordJobFailure(pool, job, err, ctx)` replaces `failJob` and runs **one transaction**: (1) update job `failed` + `failure_code/message/is_retriable`, (2) upsert diagnostic, (3) insert `error`-level event, (4) commit. If building the diagnostic throws, the job still fails with the safe message and a minimal `{schema, failure_code, stage, redaction:{guard_hit:true}}` diagnostic (**failure recording must never itself fail the job update**).

Pipeline `RL-ADM-15` (ordered; each step pure + unit-tested):
1. **Allow-list build** — copy only contract fields from typed error/context objects (never spread an Error).
2. **Path normalization** — strip `${TMP}/gituni/<jobid>/`, `C:\Users\…`, `/home/…`, `/tmp/…`, `file://`; convert `\`→`/`; reject `..`; ≤ 300 chars; charset `[A-Za-z0-9._/@()\[\]-]` else replaced by `?`.
3. **Pattern redaction** — the `RL-SEC-01` list (`ghp_ gho_ ghu_ ghs_ ghr_ github_pat_ sb_secret_ sb_publishable_ gsk_`), JWT (`eyJ…`), `Bearer/Basic …`, DB URLs (`postgres(ql)://`, `mongodb(+srv)://`, `redis://`, `mysql://`), PEM blocks (`-----BEGIN …`), AWS `AKIA…`, Stripe `sk_live_/rk_live_`, Slack `xox[abprs]-`, Google `AIza…`, + provider signatures reused from `services/worker/src/security/secret-patterns.ts`, + every env value named in `SECRET_ENV_NAMES` (exact-substring).
4. **Entropy redaction** — any token ≥ 20 chars `[A-Za-z0-9_\-+/=]` with Shannon entropy ≥ 3.8 bits/char → `[REDACTED]` (reuses scanner `entropy` helper).
5. **PII redaction** — e-mail addresses → `[email]`; IPv4/IPv6 → `[ip]`.
6. **Parse-family rule `RL-ADM-16`** — for `StaticAnalysisError`/TypeScript diagnostics **discard the compiler message text** (it can quote source); keep only `error_class`, numeric/diagnostic code (e.g. `TS1005`), `failing_file.path`, `line`.
7. **Caps** — message ≤ 500, frame ≤ 160 chars, ≤ 12 frames, JSON ≤ 8 KB (drop `stack` first, then `message`, set `redaction.truncated`).
8. **Final assertion** — run the combined pattern + source-like detector (§13.12.4) over the result; any hit → replace that string with `[REDACTED]`, set `redaction.guard_hit=true`.

Events: failure writes `level='error'`, `code=failure_code`, `message=<user-safe message>`, `data` ⊆ `{path,line,reason,count,code}`; skipped-file notices use `warn`. Owner RLS already hides `error`-level events from users (`DATABASE_SCHEMA §4`), so admin-only detail stays admin-only. Worker console logging must call `redactSensitiveText` (closes G-2).

### 13.12.4 Read-time guard (web) — `apps/web/src/lib/admin/payload-guard.ts`

Second, independent defence applied to **every** string leaving `admin_get_job` (and any admin DTO that carries free text):
1. `redactSensitiveText()` (existing `apps/web/src/lib/errors/redaction.ts`) + the extended pattern set above.
2. **Source-like block detector:** a string is replaced when it contains ≥ 3 consecutive lines that each match code heuristics (`;`/`{`/`}`/`=>`/`import … from`/`export `/`const |let |function |class `/JSX `</[A-Za-z]`) **or** any line > 200 chars with ≥ 5 code tokens.
3. Replacement text `[REDACTED_BY_ADMIN_GUARD]`; DTO gets `diagnostic_status='guard_filtered'` and the route records `diagnostic_guard_triggered` (no content in the audit row, only job id + counts).
4. Guard failure (exception) ⇒ whole diagnostic omitted, safe message only (**fail closed**).

### 13.12.5 Hard exclusions (verified by `TC-M13-I-03/14`, `TC-SEC-07..09`)

Never reachable from admin RPCs/routes: `github_connections.*` (incl. `access_token_enc`, `token_iv`, `token_auth_tag`, `github_login`), `.env` values, `SUPABASE_*`/`GROQ_*`/crypto keys, live evidence snippets (`/api/analyses/[id]/evidence` stays **owner-only**), `analysis_snapshots`, `file_metrics`, `code_symbols`, `findings` (incl. `security_secret` redacted previews), `graph_*`, `diagram_*`, Storage objects, other users' profile free text, raw IP/hash, `repositories.html_url/description/validation_details`, `analysis_jobs.options`.

## 13.13 UI specification

Design system: **current implemented theme** — tokens in `apps/web/src/styles/theme-tokens.css` (Linen & Navy light / Carbon & Lime dark; supersedes the planning-time "GitHub Technical" tokens in `UI_UX_GUIDELINES §3`), primitives `components/ui/{Primitives,Button,FormField}.tsx`, shell `components/shell/AppShell.tsx`, `BrandLogo`. Screens are generated through the Stitch workflow (`UI_UX_GUIDELINES §2`), then converted to modular components. Files ≤ 300 LOC, functions ≤ 50 LOC (ESLint).

| Screen | Route | Key elements |
|---|---|---|
| `SCR-10` Admin shell | `/admin/**` layout | persistent **ADMIN** ribbon (amber, `ShieldCheck` icon) so admin context is never confused with user context; sub-nav tabs *Overview · Users · Jobs · Audit log*; sidebar item **Admin** (visible only when `is_admin`) in `AppShell` nav (`buildNavItems`) and mobile nav |
| `SCR-11` Overview | `/admin` | KPI cards (users, active/disabled, queue counts, failure rate, health badge), "needs attention" lists (stale/stuck jobs, latest failures), last 10 audit rows |
| `SCR-12` Users | `/admin/users` | stats strip, filter bar, table (§13.9), right drawer detail, **Disable/Enable modal** (reason select, textarea with counter, typed-confirm input, destructive button, loading/disabled-double-click guard), toast on success, inline warning when `authSync=failed` with *Retry sync* |
| `SCR-13` Jobs | `/admin/jobs` | health banner, KPI row, filters (chips + selects + date range), table with flags, live indicator ("Live · updated 3 s ago" + Pause), empty/error states |
| `SCR-14` Job detail | `/admin/jobs/[id]` | header (status, flags, ids), timeline (vertical, level icons info/warn/error), stage-timing bars, diagnostic card (structured fields; *Show technical trace* disclosure for `stack`), *guard-filtered* notice, *Copy support summary* (F37) |
| `SCR-15` Audit log | `/admin/audit` | filters, table, expandable rows (before/after), *Verify chain*, *Export CSV* |

Status colours reuse semantic tokens (emerald = active/completed, crimson = disabled/failed, amber = warning/stale/pending-backlog, navy/secondary = processing). Never colour-only: every status has text + icon (`UI-9`). All controls have accessible names; tables use `<th scope>`; modal traps focus, `Esc` closes, destructive primary button not auto-focused (`USE-5/6`). Responsive: tables → horizontally scrollable with sticky first column ≥ 360 px; drawer → full-screen sheet < 1024 px.

## 13.14 Security and threat model

| ID | Threat | Mitigation | Test |
|---|---|---|---|
| `T1` | Non-admin calls `/api/admin/*` or RPC directly | `requireAdmin()` + `admin_assert()`; 404 pages / 403 APIs; denied attempts logged | `TC-M13-I-01`, `E-02` |
| `T2` | Privilege escalation via `raw_user_meta_data` / client-sent role | `handle_new_user` ignores metadata (`SECR-08`); `user_roles` no client privileges; no grant endpoint | `TC-M1-I-16` (existing) + `TC-M13-I-11` |
| `T3` | IDOR (acting on arbitrary user/job ids) | admin may legitimately target any id; UUID-validated; protected-target rules; audit | `TC-M13-I-06` |
| `T4` | Compromised admin session | no impersonation, no data export besides audit CSV, rate limits, full audit trail, optional step-up (F40) and MFA recommendation (OQ-21) | `TC-M13-I-16` |
| `T5` | Secrets/source leak via diagnostics | write-time sanitizer + read-time guard + canary tests + hard exclusions | `TC-M13-U-04..06`, `I-14`, `TC-SEC-07` |
| `T6` | XSS via username/repo/commit/diagnostic text | React text rendering only, no `dangerouslySetInnerHTML` (lint), CSP | `TC-SEC-05` (extended) |
| `T7` | CSV/formula injection in audit export | cell neutralisation, `text/csv; charset=utf-8`, `Content-Disposition: attachment` | `TC-M13-U-07` |
| `T8` | Audit tampering / deletion | no client privileges, append-only triggers, hash chain + verify | `TC-M13-I-10` |
| `T9` | Admin lockout / admin abuse | cannot disable self or any admin; last-admin protection in script | `TC-M13-I-06` |
| `T10` | CSRF on mutations | same-origin check, JSON content-type, `SameSite=Lax` cookies | `TC-M13-I-16` |
| `T11` | Realtime leak | admin tables/diagnostics never in publication | `TC-M13-I-02` |
| `T12` | Cache leakage | `no-store`, `Vary: Cookie`, `noindex` | `TC-M13-I-17` |
| `T13` | Enumeration via e-mail search | search never returns unmasked e-mail; reveal is audited + rate-limited | `TC-M13-I-04` |
| `T14` | SQL injection in filters/sort | typed params, `CASE` allow-listed sort, no dynamic SQL | `TC-M13-I-12` |

New rules: `SECR-40..SECR-58` ([SECURITY_AND_PRIVACY.md §7.11](SECURITY_AND_PRIVACY.md)); rules `RL-ADM-01..22` ([RULES_AND_ALGORITHMS.md §5.21](RULES_AND_ALGORITHMS.md)).

## 13.15 Edge cases

See `EC-33..EC-44` in [RULES_AND_ALGORITHMS.md §5.20](RULES_AND_ALGORITHMS.md). Highlights: disabling a user with a *processing* job; two admins toggling the same user concurrently; Auth ban API down; admin disabled while on an admin page (next request → 404/redirect); job failed before the diagnostic writer existed; diagnostic contains a secret that no pattern knows (entropy + guard + canary); private repository masking vs correlation; huge audit export.

## 13.16 Implementation order and file map

Order (details/effort in [MODULE_13.md §6](modules/MODULE_13.md) and [MASTER_IMPLEMENTATION_PLAN §8.7a](MASTER_IMPLEMENTATION_PLAN.md)): `T-M13-00` approval → `01` audit + triggers + enum → `02/03/04` RPCs (users, jobs, status+queue changes) → `05` worker sanitizer **(parallelisable)** → `06` web foundation (guard/nav/proxy) → `07` users UI → `08` enable/disable → `09` jobs UI → `10` job detail + guard → `11` audit UI/export/verify → `12` overview/analytics (ST) → `13` tests → `14` docs/gate G13.

```
supabase/migrations/202612110001_module13_platform_admin.sql
scripts/grant-admin.mjs                      scripts/test-module13-db.mjs   (+ add to npm run db:test)
packages/config/admin.yaml
packages/contracts/src/admin.ts              (DTO types + Zod, job_diagnostic/1 schema)
services/worker/src/diagnostics/{build-diagnostic,redact,patterns,record-failure,source-like}.ts
services/worker/src/__tests__/module13-diagnostics.test.ts
apps/web/src/lib/admin/{guard,rpc,dto,masking,reasons,health,csv,payload-guard,rate-limit}.ts
apps/web/src/lib/admin/__tests__/module13.test.ts
apps/web/src/lib/supabase/auth-ban.ts        (server-only; the ONLY admin-path use of the service key)
apps/web/src/app/(app)/admin/{layout,page}.tsx
apps/web/src/app/(app)/admin/{users,jobs,audit}/page.tsx   apps/web/src/app/(app)/admin/jobs/[id]/page.tsx
apps/web/src/app/api/admin/**/route.ts       (paths in §13.8)
apps/web/src/features/admin/{shell,overview,users,jobs,audit,shared}/…
apps/web/src/components/shell/AppShell.tsx   (isAdmin prop → Admin nav item)
apps/web/src/proxy.ts                        (add "/admin")
```

## 13.17 Module-specific performance targets

Verified on a seeded synthetic dataset (test data only; product runtime stays 100 % real data):

| ID | Target | Method |
|---|---|---|
| `ADM-PER-1` | `admin_list_users` p95 ≤ 1.5 s at 10 000 profiles, any filter combination | `test-module13-db.mjs` timing on seeded rows + `EXPLAIN` uses indexes |
| `ADM-PER-2` | `admin_list_jobs` p95 ≤ 2 s at 50 000 jobs | same |
| `ADM-PER-3` | `admin_job_summary` p95 ≤ 1 s at 50 000 jobs (poll-safe) | same |
| `ADM-PER-4` | `admin_get_job` p95 ≤ 500 ms incl. ≤ 200 events | same |
| `ADM-PER-5` | Disable action end-to-end (RPC + Auth sync) ≤ 3 s | e2e timing |
