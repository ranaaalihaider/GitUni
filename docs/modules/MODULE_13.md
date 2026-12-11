# Module 13: Platform Administration

**Contents:** [1 Overview & SRS mapping](#1-overview-and-srs-mapping) · [2 Pre-coding approval gate (`G13-approval`)](#2-pre-coding-approval-gate-g13-approval) · [3 Complete feature checklist](#3-complete-feature-checklist) · [4 Functional & technical requirements](#4-functional-and-technical-requirements) · [5 Frontend implementation tasks](#5-frontend-implementation-tasks) · [6 Backend, database & worker tasks](#6-backend-database-and-worker-tasks) · [7 Dependencies & handover](#7-dependencies-and-handover) · [8 Progress, review gate G13 & change log](#8-progress-review-gate-g13-and-change-log)

## 1. Overview and SRS mapping

- **Goal:** Provide a restricted **System Administrator** panel that (1) lists registered accounts with their current statuses, (2) enables/disables accounts with an immutable, hash-chained audit record, (3) monitors repository-analysis jobs and their processing status across all users, and (4) lets the administrator inspect sanitized failure details of unsuccessful jobs **without ever exposing credentials, access tokens, private source code or other sensitive data**.
- **SRS Scope:** Section `1.7.13` (`FE-1..FE-4`), Table 2.16 `FR13.1..FR13.4`, Event–Response `ER-25..ER-28`, Objective `BO-10`, Table 2.1 *System Administrator*, Use-case figure 2.1 (*Manage Users*, *Monitor … Analysis Jobs*); reuses `SEC-1`, `SEC-2`, `SEC-3`, `SEC-4`, `REL-3`, `UI-2/5/6/9/12`, `USE-5/6`.
- **Phase 1 Weight (proposed, `OQ-16`):** **`10.0%`** (`40` Module 13 features: 31 Must · 6 Should · 3 Could). Adding this module re-bases the other Phase 1 weights — see [MASTER_IMPLEMENTATION_PLAN §8.11](../MASTER_IMPLEMENTATION_PLAN.md).
- **Authoritative specification:** [ADMIN_SPECIFICATION.md](../ADMIN_SPECIFICATION.md) (architecture, DDL, RPC contracts, sanitization pipeline, UI, threat model, file map). This file is the **tracker**; do not duplicate spec text here.
- **Current Status:** **`39 / 40` features implemented & verified (`100%` of Must & Should; `Gate G13 Passed`; optional Could `F40` deferred).**

---

## 2. Pre-coding approval gate (`G13-approval`)

Module 13 changes what administrators may *see* and *do* to other people's accounts. Following the Module 5 precedent, **no Module 13 code is written until the owner approves the decisions below** (recommended default in bold; approving the gate = accepting all defaults).

| # | Decision | Recommended default | Alternatives |
|---|---|---|---|
| `PROP-A` | **Phase 1 re-weighting** (`OQ-16`) | **M13 = 10 %; M1 9 · M2 13 · M3 20 · M4 22 · M5 20 · cross-cutting 6** | keep old weights and let Phase 1 exceed 100 %; or give M13 a different weight |
| `PROP-B` | **Jobs are read-only for admins** (`OQ-17`) — no cancel/retry/delete; FR13.3 says *monitor/view* | **Read-only** | add admin "retry job" / "cancel job" later (Phase 2) |
| `PROP-C` | **Private-repository masking** (`OQ-18`) — admins see `private · <repo-id8>`, not `owner/name` | **Mask private repo names** | show full names to admins |
| `PROP-D` | **Disabled-user messaging** (`OQ-19`) — user sees the generic disabled page only (no reason, no admin identity) | **Generic only** | show reason category to the user |
| `PROP-E` | **Disable side-effects** — pending jobs fail with `ACCOUNT_DISABLED`; processing jobs finish but stay hidden; Auth ban sync; admins cannot be disabled via the app | **As specified** | let pending jobs stay queued; allow admin-vs-admin disable |
| `PROP-F` | **E-mail visibility** — masked by default, audited *Reveal* | **Masked + audited reveal** | never reveal; or always show |
| `PROP-G` | **Worker liveness is inferred** from job heartbeats (`OQ-20`); no worker table | **Inferred (labelled)** | add `worker_heartbeats` table now |
| `PROP-H` | **MFA/step-up** (`OQ-21`) — not built in Phase 1; recommend Supabase TOTP for the admin account; optional step-up feature `F40` | **Defer MFA, build F40 as stretch** | require AAL2 for all admin actions |

- **Approval status:** `[x] Approved by user on 2026-12-12` (`T-M13-00`, all recommended defaults `PROP-A..H` adopted).

---

## 3. Complete feature checklist

`Pri`: Must=3 · Should=2 · Could=1 (weights for progress). `Set`: FB = first build, ST = stretch.

| Done | ID | Feature | Pri | Set | SRS / Type Ref | Verification Test |
|---|---|---|---|---|---|---|
| [x] | `P1-M13-F01` | **Admin authority gate:** `requireAdmin()` (getUser + `is_admin()` RPC) on every admin page/route; non-admin pages → 404, APIs → 403; DB re-checks inside every `admin_*` RPC; disabled admin = non-admin | Must | FB | `FR13.1 BR`, `SEC-1` | `TC-M13-U-01`, `I-01`, `E-02` |
| [x] | `P1-M13-F02` | **Admin bootstrap & role provisioning:** `scripts/grant-admin.mjs` (grant/revoke by e-mail; refuses unverified/disabled/no-profile; refuses removing last active admin); **no UI/API path** to change roles | Must | FB | `SEC-2`, `SECR-08` | `TC-M13-I-11` |
| [x] | `P1-M13-F03` | **Admin navigation & layout:** `Admin` item only for admins (sidebar + mobile), `/admin` layout with tabs, persistent ADMIN ribbon, `noindex` | Must | FB | `UI-2`, `UI-3` | `TC-M13-E-01`, `E-02` |
| [x] | `P1-M13-F04` | **Admin overview dashboard** (`/admin`): user KPIs, queue health, latest failures, last 10 audit rows | Should | FB | `ER-25/27` | `TC-M13-E-03` |
| [x] | `P1-M13-F05` | **Admin API hardening:** Zod validation, pagination caps, central safe-error catalogue, `no-store`, same-origin check, per-admin rate limits, request ids | Must | FB | `SEC-3`, `SECR-26/32/50/53` | `TC-M13-I-16`, `I-17` |
| [x] | `P1-M13-F06` | **Registered-user list:** server-side pagination (25/100), sort | Must | FB | `FE-1`, `FR13.1`, `ER-25` | `TC-M13-I-03`, `E-01` |
| [x] | `P1-M13-F07` | **List columns:** user, category, status badge, masked e-mail, GitHub status, joined, last sign-in, repo/job counters | Must | FB | `FE-1` | `TC-M13-I-03` |
| [x] | `P1-M13-F08` | **Search, filters & sort** (username/display-name prefix, exact e-mail match without echo, status, category, admin, verified, GitHub) | Must | FB | `FE-1` | `TC-M13-I-03/04/12` |
| [x] | `P1-M13-F09` | **User detail drawer:** operational metadata only (ids, status + since, counters, GitHub status, ≤ 20 auth events without IP, ≤ 20 admin actions) | Must | FB | `FE-1` | `TC-M13-I-03`, `E-01` |
| [x] | `P1-M13-F10` | **E-mail masking + audited reveal** (5/min) | Must | FB | `SEC-2`, `BO-10` | `TC-M13-U-03`, `I-04` |
| [x] | `P1-M13-F11` | **User statistics strip** (total/active/disabled/unverified/admins/new 7 d & 30 d/by category) | Should | FB | `FE-1` | `TC-M13-I-03` |
| [x] | `P1-M13-F12` | **Current-status presentation:** Active/Disabled badge + derived chips (Unverified e-mail, Onboarding incomplete, Admin); no invented statuses | Must | FB | `FE-1`, `FR13.1` | `TC-M13-E-01` |
| [x] | `P1-M13-F13` | **Disable-account action** (reason code + text 10–500, typed username confirmation) | Must | FB | `FE-2`, `FR13.2`, `ER-26` | `TC-M13-I-05`, `E-01` |
| [x] | `P1-M13-F14` | **Enable-account action** (same inputs, symmetric) | Must | FB | `FE-2`, `FR13.2` | `TC-M13-I-09`, `E-01` |
| [x] | `P1-M13-F15` | **Action guardrails:** no self-action, no admin targets, idempotent no-op, row lock, mutation rate limit | Must | FB | `FR13.2 BR`, `SEC-2` | `TC-M13-I-06` |
| [x] | `P1-M13-F16` | **Atomic `admin_set_account_status` RPC:** status change + pending-job cancel + audit row in one transaction (rollback on audit failure) | Must | FB | `FR13.2 BR` | `TC-M13-I-05` |
| [x] | `P1-M13-F17` | **Session containment:** RLS + proxy immediate block; Supabase Auth ban/unban sync after commit; failure surfaced + retry (audited); DB state authoritative | Must | FB | `FR1.2 BR`, `SEC-4`, `SECR-07` | `TC-M13-I-07/08`, `E-01` |
| [x] | `P1-M13-F18` | **Queue interaction:** pending jobs → `failed/ACCOUNT_DISABLED` (retriable); `claim_next_job()` skips disabled owners; processing jobs finish hidden | Must | FB | `EC-31`, `REL-2` | `TC-M13-I-05/07/09` |
| [x] | `P1-M13-F19` | **Immutable administrative audit log** (append-only table, no client privileges, update/delete/truncate blocked) | Must | FB | `FR13.2 BR`, `BO-10` | `TC-M13-I-10` |
| [x] | `P1-M13-F20` | **Audit coverage:** every admin mutation & sensitive read recorded (actor, target, action, reason, before/after, request id, hashed IP, UA family); role grants/revokes via DB trigger | Must | FB | `FR13.2 BR` | `TC-M13-I-05/10/11` |
| [x] | `P1-M13-F21` | **Audit log viewer** (filters, pagination, expandable before/after) | Must | FB | `FR13.2 BR` | `TC-M13-I-12`, `E-05` |
| [x] | `P1-M13-F22` | **Audit CSV export** (≤ 10 000 rows, injection-safe, itself audited) | Could | ST | `BO-10` | `TC-M13-U-07`, `I-18` |
| [x] | `P1-M13-F23` | **Tamper-evident hash chain** + `Verify chain` | Should | ST | `BO-10` | `TC-M13-I-10` |
| [x] | `P1-M13-F24` | **Analysis-jobs monitor list** (all users, paginated) | Must | FB | `FE-3`, `FR13.3`, `ER-27` | `TC-M13-I-12`, `E-03` |
| [x] | `P1-M13-F25` | **Job row operational fields:** status badge, stage/progress, trigger, attempt, queue wait, duration, worker (short), heartbeat age, failure code (no options/payloads) | Must | FB | `FR13.3 BR`, `UI-6` | `TC-M13-I-12/15` |
| [x] | `P1-M13-F26` | **Job filters & sort** (status, stage, trigger, failure code, user, repo, date range, stale/stuck) | Must | FB | `FE-3` | `TC-M13-I-12` |
| [x] | `P1-M13-F27` | **Queue-health summary & health banner** (healthy/degraded/down, counts, oldest pending, failure rate, p50/p90) | Must | FB | `FE-3`, `UI-6` | `TC-M13-U-08`, `I-13` |
| [x] | `P1-M13-F28` | **Near-real-time refresh** (5 s visibility-aware polling, pause toggle, back-off) | Should | FB | `UI-12` | `TC-M13-E-03` |
| [x] | `P1-M13-F29` | **Stale/stuck detection flags** aligned with the 120 s reaper and 15 min job timeout | Must | FB | `REL-5`, `EC-28` | `TC-M13-U-08`, `I-13` |
| [x] | `P1-M13-F30` | **Private-repository masking** in all admin views (`private · <repo-id8>`) | Must | FB | `FR13.3 BR`, `SEC-3` | `TC-M13-U-09`, `I-15` |
| [x] | `P1-M13-F31` | **Failed-job inventory** (failed list with code, safe message, stage, retriable, attempt) | Must | FB | `FE-4`, `FR13.4`, `ER-28` | `TC-M13-I-12`, `E-03` |
| [x] | `P1-M13-F32` | **Job detail view:** lifecycle timeline (all event levels), stage timings, retry lineage, sanitized diagnostic card (`/admin/jobs/[id]`) | Must | FB | `FE-4`, `ER-28` | `TC-M13-E-03` |
| [x] | `P1-M13-F33` | **Worker-side sanitized diagnostic writer** (`job_diagnostic/1`, allow-list, 8-step redaction, `error`/`warn` events, transactional with job failure; closes gaps G-1/G-2/G-4) | Must | FB | `FR13.4 BR`, `REL-3`, `SEC-3`, `ER-22` | `TC-M13-U-04/05/10`, `I-14` |
| [x] | `P1-M13-F34` | **Read-time admin payload guard** (second-pass redaction + source-like-block detector, fail-closed, audited) | Must | FB | `FR13.4 BR`, `SEC-3` | `TC-M13-U-05/06`, `I-14` |
| [x] | `P1-M13-F35` | **Hard data exclusions** (tokens, ciphertext, source/evidence, analysis results, secret-scan previews, profile free text, IP data) enforced by RPC allow-lists | Must | FB | `FR13.3/13.4 BR`, `SEC-1`, `SEC-3` | `TC-M13-I-02/03/14`, `TC-SEC-07..09` |
| [x] | `P1-M13-F36` | **Failure analytics** (top failure codes, by stage, retriable ratio, 7-day trend) | Should | ST | `FE-4` | `TC-M13-I-13` |
| [x] | `P1-M13-F37` | **Copy-safe support summary** (job id, code, stage, timestamps only) | Could | ST | `FE-4` | `TC-M13-E-03` |
| [x] | `P1-M13-F38` | **Admin UI screens** `SCR-10..15` via Stitch + current theme tokens; loading/empty/error states; keyboard/a11y; responsive 360→1920 px | Must | FB | `UI-2/3/5/6/9/12`, `USE-5/6` | `TC-M13-E-04` |
| [x] | `P1-M13-F39` | **Access-denied logging** (`auth_events.admin_access_denied`) | Should | ST | `SEC-1`, `BO-10` | `TC-M13-I-01` |
| [ ] | `P1-M13-F40` | **Step-up confirmation** for disable (re-sign-in within last 15 min) — *optional Could deferred* | Could | ST | `SEC-4` | `TC-M13-E-01` |

**Totals:** 40 features · 31 Must · 6 Should (`F04, F11, F23, F28, F36, F39`) · 3 Could (`F22, F37, F40`) · FB 34 · ST 6 · weighted score 108.

---

## 4. Functional and technical requirements

- **Specification authority:** [ADMIN_SPECIFICATION.md](../ADMIN_SPECIFICATION.md) (`§13.1–13.17`), rules `RL-ADM-01..22` ([RULES_AND_ALGORITHMS §5.21](../RULES_AND_ALGORITHMS.md)), security rules `SECR-40..58` ([SECURITY_AND_PRIVACY §7.11](../SECURITY_AND_PRIVACY.md)), schema [DATABASE_SCHEMA §14](../DATABASE_SCHEMA.md).
- **Hard guardrails ("Must Not Do"):** no admin RLS policies or service-key reads on user tables; no role-management UI/API; no impersonation; no admin access to analysis results, evidence snippets, tokens, `github_connections`, or profile free text; no job mutation; no `SELECT *` in admin code; no audit row mutation; no raw IP/e-mail exposure; no mock/fake data in any admin screen.
- **Quality gates (same as every module):** ESLint (max-lines 300, per-function 50, complexity 20, max-params 4, no `any`), `tsc --noEmit`, Jest unit tests, live-DB script `scripts/test-module13-db.mjs`, `next build`.

---

## 5. Frontend implementation tasks

1. **Admin foundation (`T-M13-06`):** `lib/admin/{guard,rpc,dto,rate-limit}.ts`, `(app)/admin/layout.tsx`, `AppShell` `isAdmin` prop + `Admin` nav item (`ShieldCheck`), `proxy.ts` `/admin`, central error catalogue.
2. **Users (`T-M13-07`, `T-M13-08`):** Stitch → React for `SCR-12`; `features/admin/users/{UsersTable,UsersFilters,UserDrawer,StatusModal,StatsStrip}`; reveal-email control; disable/enable modal with typed confirmation and auth-sync warning.
3. **Jobs (`T-M13-09`, `T-M13-10`):** `SCR-13/14`; `features/admin/jobs/{JobsTable,JobsFilters,HealthBanner,LivePoller,JobTimeline,DiagnosticCard}`; `useAdminPolling` (visibility-aware, back-off).
4. **Audit + overview (`T-M13-11`, `T-M13-12`):** `SCR-15/11`; `AuditTable`, `ChainVerifyButton`, CSV export link; overview KPI cards.

## 6. Backend, database and worker tasks

| ID | Task | Deliverable | Effort | Owner | Deps | Acceptance |
|---|---|---|---|---|---|---|
| `T-M13-00` | **Approval gate:** present `PROP-A..H`, record decision here | updated §2 | 0.5 | A+B | — | `G13-approval = approved` recorded |
| `T-M13-01` | **Migration part 1:** `admin_action` enum, `admin_audit_log`, `_admin_audit_write`, append-only + hash-chain triggers, `audit_user_roles_change`, `auth_event_type` value, performance indexes, `admin_assert` | migration + types | 1.5 | A | T-M13-00 | immutability + role-trigger tests pass |
| `T-M13-02` | **User RPCs:** `admin_user_stats`, `admin_list_users`, `admin_get_user`, `admin_reveal_user_email` | SQL + DTO schemas | 2 | A | T-M13-01 | allow-list + authz matrix pass |
| `T-M13-03` | **Job RPCs:** `admin_job_summary`, `admin_list_jobs`, `admin_get_job`, `admin_failure_breakdown` | SQL | 2 | B | T-M13-01 | filters/metrics exact on seeded data; perf targets met |
| `T-M13-04` | **Status RPC + queue changes:** `admin_set_account_status`, `claim_next_job` skip disabled owners, `reap_stale_jobs` diagnostic, audit RPCs (`admin_list_audit`, `admin_export_audit`, `admin_verify_audit_chain`) | SQL | 1.5 | A | T-M13-01 | atomicity + guardrail + claim tests pass |
| `T-M13-05` | **Worker diagnostics:** `services/worker/src/diagnostics/*`, replace `failJob` with `recordJobFailure`, redact console logs, `warn/error` events, canary tests | code + tests | 3 | B | — (parallel) | fault injection ≥ 99 % rows have diagnostics (`REL-3`); canary 0 leaks |
| `T-M13-06` | **Web foundation:** guard, rpc wrapper, nav, proxy, rate limit, error catalogue, `contracts/admin.ts`, `grant-admin.mjs`, `admin.yaml` | code | 2 | A | T-M13-02 | non-admin 404/403 |
| `T-M13-07` | **Users UI + API** (list, filters, drawer, stats, reveal) | code + Stitch screens | 3.5 | A | T-M13-06 | `TC-M13-E-01` (part) |
| `T-M13-08` | **Enable/disable flow + auth ban sync + retry** | code | 2 | A | T-M13-04, 07 | `TC-M13-E-01`, `I-07/08` |
| `T-M13-09` | **Jobs UI + API + polling + health** | code | 3 | A | T-M13-03, 06 | `TC-M13-E-03` |
| `T-M13-10` | **Job detail + diagnostic card + payload guard** | code | 2.5 (A 1.5 + B 1.0) | A+B | T-M13-05, 09 | guard + canary tests pass |
| `T-M13-11` | **Audit viewer + CSV export + chain verify** | code | 2 | A | T-M13-04, 06 | `TC-M13-U-07`, `I-10/18` |
| `T-M13-12` | **Overview + failure analytics + support summary** *(stretch)* | code | 1.5 | A | T-M13-09 | KPIs equal RPC data |
| `T-M13-13` | **Tests:** unit (`module13.test.ts` web + worker), live-DB `scripts/test-module13-db.mjs`, Playwright e2e, axe audit, perf seeding | tests | 3.5 | B | T-M13-11 | all `TC-M13-*` pass |
| `T-M13-14` | **Docs/trackers + review gate `G13`** | docs | 0.5 | A | T-M13-13 | `G13` checklist signed |

**Total ≈ 31.0 pd** (A ≈ 21.25, B ≈ 9.75). Ordering/parallelism: `T-M13-05` can start immediately after approval (independent of web); `02/03/04` can overlap after `01`.

---

## 7. Dependencies and handover

- **Upstream prerequisites:** `G1` (`profiles`, `user_roles`, `is_admin()`, `auth_events`, `current_user_active()`), `G2` (`analysis_jobs`, `analysis_job_events`, `analysis_job_diagnostics`, queue RPCs, worker failure path), `G3`/`G4`/`G5` are **not** dependencies (admins never read analysis results).
- **Foundation gaps closed by this module:** `G-1..G-8` in [ADMIN_SPECIFICATION §13.5](../ADMIN_SPECIFICATION.md).
- **Feeds Phase 2:** `HO-12` — `admin_audit_log` (immutable, verifiable) and `admin_*` RPC pattern are reusable by **Module 10** (leaderboard moderation), **Module 12** (report/AI-assistant abuse review) and any future admin feature; the sanitized `job_diagnostic/1` becomes the standard failure record for the Module 6 training/inference jobs.

---

## 8. Progress, review gate G13 and change log

- **Pre-coding approval (`G13-approval`):** **`Approved (2026-12-12)`**
- **Implemented features:** **`39 / 40`** (`P1-M13-F01..F39`; optional Could `P1-M13-F40` deferred)
- **Pending tasks:** None (Gate `G13` passed on `2026-12-12`)
- **Gate `G13` exit criteria:** `[x]` `G13-approval` recorded · `[x]` all 31 Must & 6 Should checkboxes (+ `F22`, `F37`) implemented & verified (`F40` Could deferred) · `[x]` `eslint` 0 errors · `[x]` `tsc --noEmit` 0 errors · `[x]` `module13.test.ts` (web Jest) & `module13-diagnostics.test.ts` (worker `node:test`) passing · `[x]` `scripts/test-module13-db.mjs` passing against live Supabase DB (authz matrix, audit immutability/hash chain, guardrails, queue disable/enable, private repo masking, canary 0 leaks) · `[x]` `next build` green · `[x]` `IMPLEMENTATION_PROGRESS.md`, `TECHNICAL_DECISIONS.md`, `DATABASE_SCHEMA.md` updated.

| Date | Change |
|---|---|
| `2026-12-11` | Module 13 added to Phase 1 scope by owner decision; full specification and tracker authored (no code yet). Foundation gaps `G-1..G-8` identified from code review. |
| `2026-12-12` | `G13-approval` granted by user. Implemented migration `202612110001`, all 13 `admin_*` RPCs, hash-chained append-only `admin_audit_log`, worker diagnostic sanitizer (`services/worker/src/diagnostics/`), read-time payload guard, 13 `/api/admin/*` routes, `/admin/**` UI screens (`SCR-10..15`), `scripts/grant-admin.mjs`, unit tests (web + worker), and live DB/RLS test suite (`scripts/test-module13-db.mjs`). Gate `G13` passed (`39 / 40`; optional Could `F40` deferred). |
