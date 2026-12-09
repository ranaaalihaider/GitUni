# Module 2: GitHub Integration and Repository Management

**Contents:** [1 Overview & SRS mapping](#1-overview-and-srs-mapping) · [2 Complete feature checklist](#2-complete-feature-checklist) · [3 Functional & technical requirements](#3-functional-and-technical-requirements) · [4 Frontend implementation tasks](#4-frontend-implementation-tasks) · [5 Backend, Worker & Supabase implementation tasks](#5-backend-worker-and-supabase-implementation-tasks) · [6 Dependencies & handover](#6-dependencies-and-handover) · [7 Progress, review gate G2 & change log](#7-progress-review-gate-g2-and-change-log)

## 1. Overview and SRS mapping

- **Goal:** Let authenticated users securely connect their GitHub account without sharing passwords, optionally grant private-repository read access via explicit consent, browse or paste repository URLs, validate Next.js + TypeScript eligibility, retrieve pinned commit tarballs safely, manage asynchronous analysis job lifecycles and history, trigger reanalysis without overwriting completed results, and select commit pairs for comparison.
- **SRS Scope:** Section `1.7.2` (`FE-1..FE-5`), Mockups `M3` (repo list subset) & `M4`, Events `ER-03..ER-06`, `ER-22`, `ER-23`, Functional Requirements `FR4.1–FR4.9` (`+ FR2.3/2.4` connection mechanics), Non-Functional Requirements `SEC-1`, `SEC-3`, `SEC-6`, `REL-2`, `REL-3`, `REL-5`, `REL-6`, `PER-2`, `USE-1`, `USE-3`, `UI-6`, `UI-11`, `UI-12`, `CI-2`, `CI-5`, `CI-6`, `CI-8`, `SI-1..3`, Constraints `LI-1..LI-4`, `LI-10`, `LI-11`, `CON-4`, `CON-9`, `CON-10`, `CON-13`.
- **Phase 1 Weight:** **`15.0%`** (`31` Module 2 features + `2` Minimal Shell features = `33` features).
- **Current Status:** **`33 / 33` features implemented** (`15.0% / 15.0%` Phase 1 weight). **Ready for Gate `G2` Review.**

---

## 2. Complete feature checklist

### 2.1 Minimal Shell features delivered in Module 2
| Done | ID | Feature | Pri | Set | SRS Ref | Verification |
|---|---|---|---|---|---|---|
| [x] | `P1-SH-F03` | Repository list page (`/repositories` with live job status + Import/Analyze CTA) | Must | FB | `FR3.7` (subset), `FR4.6` | `next build`, `eslint` |
| [x] | `P1-SH-F08` | Consistent Repository + Snapshot (commit) selector control (`SnapshotSelector.tsx`) | Must | FB | `UI-11` | `tsc`, `eslint`, `next build` |

### 2.2 Module 2 features
| Done | ID | Feature | Pri | Set | SRS Ref | Verification |
|---|---|---|---|---|---|---|
| [x] | `P1-M2-F01` | Server-side GitHub OAuth connect flow (HMAC-signed `state` cookie, default scope `read:user`) | Must | FB | `FE-1`, `FR2.3`, `LI-3`, `SI-2` | `TC-M2-U-02`, `/api/github/connect/start` & `callback` |
| [x] | `P1-M2-F02` | AES-256-GCM encrypted token storage (`access_token_enc` server-only, `REVOKE ALL` from clients) | Must | FB | `SEC-3`, `CI-4` | `TC-M2-U-02`, live `TC-M2-I-18` (`db:test`) |
| [x] | `P1-M2-F03` | Disconnect GitHub (revokes grant at GitHub, wipes ciphertext, preserves completed analyses) | Must | FB | `FR2.4` | `/api/github/disconnect`, `connection-store.ts` |
| [x] | `P1-M2-F04` | Token health check & `revoked` detection (`401` marks `revoked`, fails active jobs retriably, UI banner) | Must | FB | `LI-2`, `CI-5` | `client.ts`, `connection-store.ts`, `GitHubConnectionCard` |
| [x] | `P1-M2-F05` | Explicit, revocable `"Enable private repositories"` consent & `repo` scope upgrade (`consent=confirmed`) | Must | FB | `CON-10`, `LI-2`, `LI-3` | `GitHubConnectionCard`, `connect/start/route.ts` |
| [x] | `P1-M2-F06` | Paginated, searchable selector of user's accessible GitHub repositories (`/api/github/repos`) | Must | FB | `FR4.2`, `FE-3` | `ImportRepositoryPanel`, `next build` |
| [x] | `P1-M2-F07` | Repository URL parser & normalizer with descriptive hints & SSRF blocking | Must | FB | `FR4.1`, `USE-3` | `TC-M2-U-01` (Jest) |
| [x] | `P1-M2-F08` | Uniform `REPO_NOT_FOUND_OR_INACCESSIBLE` access check across missing & unauthorized private repos | Must | FB | `FR4.1 BR`, `SEC-6`, `ER-03` | `validator.ts`, `TC-M2-U-03` |
| [x] | `P1-M2-F09` | Repository metadata retrieval (`getRepositoryMetadata` + ETag cache) | Must | FB | `FE-2`, `FR4.4`, `PER-2` | `client.ts` |
| [x] | `P1-M2-F10` | Paginated branch listing with default branch preselected & head SHA (`/api/repositories/[id]/branches`) | Must | FB | `FE-2` | `next build` |
| [x] | `P1-M2-F11` | Commit listing per branch with `repository_commits` caching (`/api/repositories/[id]/commits`) | Must | FB | `FE-2` | `next build` |
| [x] | `P1-M2-F12` | Next.js + TypeScript technology validation (`RL-VAL-01..09`) at target commit | Must | FB | `FR4.3`, `ER-04/05`, `SEC-6` | `TC-M2-U-04` (Jest), `validator.ts` |
| [x] | `P1-M2-F13` | Rejection handling storing structured reason code & user message (zero jobs created; DB trigger enforced) | Must | FB | `ER-05`, `FR4.9` | Live `TC-M2-I-05` (`db:test`) |
| [x] | `P1-M2-F14` | Ephemeral tarball retrieval at pinned SHA (`tar-stream`, redirect auth-stripping, zip-slip/symlink/size guards, `finally` cleanup) | Must | FB | `FR4.4`, `ER-03/06`, `FE-2` | `TC-M2-U-04` (Jest), `services/worker` |
| [x] | `P1-M2-F15` | Immutable 40-hex commit SHA pinning on job creation (`CHECK` constraint + resolver) | Must | FB | `FR5.9 BR`, `FR6.2 BR` | `202612090003` migration |
| [x] | `P1-M2-F16` | Validated analysis job enqueueing (`status = pending`, DB trigger `trg_analysis_jobs_require_accepted_repo`) | Must | FB | `FR4.5`, `ER-06` | Live `TC-M2-I-05` (`db:test`) |
| [x] | `P1-M2-F17` | Analysis job lifecycle (`pending → processing → completed \| failed`) with stage & progress % | Must | FB | `FR4.7`, `UI-6`, `ER-22` | `JobStatusBadge`, `services/worker` |
| [x] | `P1-M2-F18` | Failure recording (`failure_code`, safe message, server-only `analysis_job_diagnostics`, `is_retriable`) | Must | FB | `ER-22`, `REL-3`, `REL-6` | Live `TC-M2-I-18` (`db:test`) |
| [x] | `P1-M2-F19` | Imported repositories list for authenticated owner (forced RLS enforced) | Must | FB | `FR4.6` | Live `TC-M2-I-20` (`db:test`) |
| [x] | `P1-M2-F20` | Per-repository analysis history view (`/repositories/[id]`) | Must | FB | `FE-4`, `FR4.6` | `RepositoryDetailWorkspace`, `next build` |
| [x] | `P1-M2-F21` | Reanalysis creating a fresh job while preserving 100% of prior completed snapshots | Must | FB | `FR4.8`, `ER-23`, `REL-2` | `/api/repositories/[id]/analyses`, `job-service.ts` |
| [x] | `P1-M2-F22` | Repository management: soft archive/restore + confirmed `delete_repository_data()` | Must | FB | `FE-4` | Live `TC-M2-I-17/20` (`db:test`) |
| [x] | `P1-M2-F23` | Two-commit comparison selector (`commit_comparisons` + auto-queueing missing commit jobs) | Must | ST | `FE-5`, `CON-13`, `LI-10` | Live `TC-M2-I-15` (`db:test`), `/api/comparisons` |
| [x] | `P1-M2-F24` | GitHub rate-limit & transient-error layer (`x-ratelimit-*`, `retry-after`, ETag, 5xx retry) | Must | FB | `LI-4`, `CON-9`, `CI-8`, `REL-6` | `TC-M2-U-03` (Jest), `client.ts` |
| [x] | `P1-M2-F25` | Central safe error mapper (`{ code, message }`, zero credential/source disclosure) | Must | FB | `FR4.9`, `SEC-3` | `safe-errors.ts`, `redaction.ts` |
| [x] | `P1-M2-F26` | Per-user concurrency (`≤ 2` active jobs) & daily quota (`≤ 20` analyses/day) | Should | FB | `LI-4`, `LI-11` | `job-service.ts` |
| [x] | `P1-M2-F27` | Postgres worker queue (`claim_next_job` `SKIP LOCKED`), 30 s heartbeat & 120 s `reap_stale_jobs()` | Must | FB | `REL-1`, `REL-5` | Live `TC-M2-I-10/11` (`db:test`) |
| [x] | `P1-M2-F28` | Hard repository size caps (`≤ 150 MB` archive, `≤ 100 MB` extracted, `≤ 3 000` source files, `≤ 1 MB` single file) | Must | FB | `LI-11`, `CON-18` | `TC-M2-U-04` (Jest), `archive.ts` |
| [x] | `P1-M2-F29` | Duplicate active-job prevention via partial unique index on `(repository_id, commit_sha)` | Should | FB | `ER-23` | Live `TC-M2-I-08` (`db:test`) |
| [x] | `P1-M2-F30` | Live job status updates via Supabase Realtime (`postgres_changes`) with 3 s polling fallback | Should | FB | `UI-12`, `FR4.7` | `useJobRealtime.ts`, `supabase_realtime` pub |
| [x] | `P1-M2-F31` | Repository Management UI (`SCR-05`, `SCR-06`) styled with Stitch GitHub Technical tokens | Must | FB | `FR4.x`, `UI-2/3/6`, `M4` | `next build`, `eslint` |

---

## 3. Functional and technical requirements

- **Applied SQL migration on `uezfaiondgwlhirwotao`:**
  - `supabase/migrations/202612090003_module2_github_repos_jobs.sql` (`github_connections`, `github_connections_public` view, `repositories`, `repository_commits`, `analysis_configs`, `analysis_jobs`, `analysis_job_diagnostics`, `analysis_job_events`, `commit_comparisons`, `owns_repository()`, `enforce_accepted_repo_for_job()`, `claim_next_job()`, `heartbeat_job()`, `reap_stale_jobs()`, `delete_repository_data()`, forced RLS + Realtime publication).
- **Docker & CI artifacts:** `docker/worker.Dockerfile`, `compose.yaml`, `.github/workflows/ci.yml`.

---

## 4. Frontend implementation tasks

- Completed: `GitHubConnectionCard` (Connect / Explicit Private Consent / Disconnect / Revoked alert), `onboarding/connect-github` wired live to `/api/github/connect/start`, `ImportRepositoryPanel` (URL + GitHub repo browser), `RepositoriesWorkspace`, `RepositoryDetailWorkspace` (branch/commit picker, reanalysis, Realtime job timeline, Retry button, Two-Commit comparison selector, delete data), `JobStatusBadge`, `useJobRealtime`, `SnapshotSelector`, `/repositories`, `/repositories/[id]`, and `/compare`.

---

## 5. Backend, Worker and Supabase implementation tasks

- Completed: `lib/crypto/token-crypto.ts` (AES-256-GCM + signed OAuth state), `lib/github/connection-store.ts`, `lib/github/client.ts`, `lib/github/validator.ts`, `lib/validation/repository.ts`, `features/repositories/job-service.ts`, 11 API route handlers (`/api/github/*`, `/api/repositories/*`, `/api/analyses/[id]/retry`, `/api/comparisons`), and `@gituni/worker` (`services/worker/src/{index,retrieval/safety,retrieval/archive}.ts`).

---

## 6. Dependencies and handover

- **Upstream prerequisites:** Gate `G1` passed; `SUPA-IN-01..04` configured.
- **Handover ready for Module 3:** `services/worker` extracts clean, validated Next.js + TypeScript source trees into `${TMP}/gituni-worker/{job_id}` inside `processClaimedJob()`, ready for Module 3's discovery/Tree-sitter/`ts-morph` static analysis pipeline to plug directly into `workDir` before committing snapshots.

---

## 7. Progress, review gate G2 and change log

- **Implemented features:** **`33 / 33`** (`100%` of Module 2 + Shell features; also closed Module 1 `P1-M1-F16`)
- **Automated verification results (`2026-12-09`):**
  - `npm run lint` (`apps/web`, `packages/contracts`, `services/worker` — strict dogfooding rules): **PASS (0 errors, 0 warnings)**
  - `npm run typecheck` (`strict: true`, all 3 workspaces): **PASS (0 errors)**
  - `npm run test` (Jest 30: `module1.test.ts` + `module2.test.ts`): **PASS (17/17)**
  - `npm run db:test` (live Supabase Postgres: M1 + M2 RLS, `SEC-1/2/4/6/7`, `SKIP LOCKED` concurrency, stale reaper `REL-5`, `delete_repository_data`): **PASS (100%)**
  - `npm run build` (Next.js 16.5.1 Turbopack): **PASS (23/23 routes + `Proxy`)**
- **Pending browser/pilot checks:** Live browser OAuth walkthrough (`TC-M2-E-01/02`) and `PER-2` / `USE-1` pilot (scheduled in `WPX T-X-01/02`).
- **Issues encountered & solved during Module 2:**
  1. Kept `analysis_job_diagnostics` in a dedicated server-only table with `REVOKE ALL` so Supabase Realtime on `analysis_jobs` can never leak internal diagnostics.
  2. Typed `tar-stream` v3 entry stream via a narrow structural interface (`TarEntryStream`) for strict TypeScript 5.9 compatibility without `any`.
