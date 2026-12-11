# 9. Testing and Validation Plan

**Contents:** [9.1 Test fixture repositories](#91-test-fixture-repositories) · [9.2 Module 1 test cases](#92-module-1-test-cases) · [9.3 Module 2 test cases](#93-module-2-test-cases) · [9.4 Module 3 test cases](#94-module-3-test-cases) · [9.5 Module 4 test cases](#95-module-4-test-cases) · [9.6 Module 5 test cases](#96-module-5-test-cases) · [9.7 Cross-cutting security tests](#97-cross-cutting-security-tests) · [9.8 Reference-tool, determinism & evidence validation](#98-reference-tool-determinism-and-evidence-validation) · [9.9 Measurable SRS acceptance criteria](#99-measurable-srs-acceptance-criteria)

## 9.1 Test fixture repositories

All fixture repositories live under `fixtures/` with committed `expected/` JSON goldens reviewed by both team members. Benchmark corpora (`B1`–`B3`) are pinned open-source Next.js + TypeScript snapshots stored as deterministic tarballs for offline CI repeatability.

| ID | Fixture name | Characteristics | What it proves |
|---|---|---|---|
| `F01` | `clean-layered-app` | 20 files, App Router; strict `presentation → state → logic → data → shared`; 0 cycles, 0 violations | Baseline layering (`RL-LAYER`), 0 false-positive violations, hand-computed metric goldens, all standard diagrams available |
| `F02` | `client-db-violation` | App Router where a `"use client"` component imports Prisma/DB client and a server `page.tsx` queries DB directly | `CLIENT_DB_ACCESS` (`CRITICAL`), `CLIENT_BAAS_ACCESS` (`HIGH`), `PRES_DB_DIRECT` (`HIGH`), DG-09 & DG-11 red boundary highlights |
| `F03` | `circular-deps` | 3-file runtime import cycle (`a → b → c → a`) + 2-file `import type` loop | Tarjan SCC detects runtime cycle (`SM-CYCLE`/`AR-CYCLE`), ignores `import type` loop (`RL-EDGE-02`), DG-10 cycle panel |
| `F04` | `routing-and-api` | App Router with `(marketing)`, `(app)` route groups, `[id]`, `[...slug]`, `loading.tsx`, `error.tsx`, `not-found.tsx`, `middleware.ts`, and `app/api/*/route.ts` | Next.js role classification (`RL-NODE-04`), entry-point protection (`RL-NODE-05`), `route_wraps` edges, DG-05 route tree |
| `F05` | `prisma-drizzle-schema` | Prisma `schema.prisma` (4 models, PK/FK, 1:1, 1:N, implicit N:M) + Drizzle table + SQL migration + `prisma.user.findMany` calls | Schema extraction (`RL-PARSE-07`), `db_access` model linking (`RL-EDGE-12`), `db_model` nodes, DG-08 ER diagram & DG-12 data flow |
| `F06` | `no-schema-app` | Valid Next.js + TS app with zero ORM schemas or SQL files | DG-08 ER diagram returns `status = unavailable`, `code = NO_SCHEMA_EVIDENCE` (never empty/fake diagram) |
| `F07` | `functional-no-classes` | Pure functional React components and hooks (0 classes, 1 standalone props interface) | DG-06 Class diagram returns `status = unavailable`, `code = FEWER_THAN_3_RELATED_CLASSES`; `LCOM4 = null` handled cleanly |
| `F08` | `over-node-cap` | 220 source files across 12 feature folders (> 150-node diagram cap) | Auto-grouping by folder/community (`FG-03`), expand/collapse drill-down (`FG-04`), visible banner `"showing … of 220 files, grouped by folder"` |
| `F09` | `tiny-repo` | 8 analyzable source files (< 15 threshold) | `too_small = true` on snapshot (`RL-DISC-10`), finding `AR-TOO-SMALL`, reliability warning banner on metrics & diagrams |
| `F10` | `tsconfig-aliases` | `tsconfig.base.json` + `extends`, `baseUrl`, `@/components/*`, multi-target fallback alias, 1 broken alias | `RL-DISC-06` alias resolution to internal files; broken alias recorded in `graph_unresolved` (`alias_unresolved`) |
| `F11` | `monorepo-workspaces` | `pnpm-workspace.yaml` with `apps/web`, `packages/ui`, `packages/domain`, multiple `tsconfig.json` files | `RL-DISC-08` single unified graph, `workspace_package` tagging, cross-package internal edges |
| `F12` | `hybrid-routers` | Coexisting `src/app/` and `src/pages/` (including `pages/api/ping.ts`, `_app.tsx`, `_document.tsx`) | `RL-DISC-09` dual-router discovery, entry-point marking, DG-05 combined route tree |
| `F13` | `barrel-chains` | Multi-hop `index.ts` re-exports (`export *`, named re-exports) + 1 barrel-induced cycle (`a → index → a`) | `is_barrel` detection, effective `via_barrel` edge to defining file + `factual_barrel_hop` (`RL-EDGE-04`), `AR-BARREL-CYCLE` |
| `F14` | `dynamic-imports` | `import('./Chart')`, `next/dynamic`, `React.lazy`, plus non-literal `import(pkgName)` | `imports_dynamic` edges (`RL-EDGE-03`), non-literal recorded in `graph_unresolved` (`dynamic_import_nonliteral`), cycle toggle (`OQ-14`) |
| `F15` | `exclusions-and-flags` | Contains `node_modules/`, `.next/`, `types.d.ts`, `vendor.min.js`, `@generated` file, `Button.test.tsx`, `next.config.mjs` | `RL-DISC-02..05` exclusions (`skipped_file_count`), `is_test`, `is_config`, `has_matching_test` pairing |
| `F16` | `broken-syntax-isolation` | 16 valid `.ts/.tsx` files + 1 severely corrupted `.tsx` file (> 20% syntax error bytes) | `RL-PARSE-02` skips and logs broken file (`parse_failure_count = 1`), job still completes cleanly |
| `F17` | `oop-and-metric-boundaries` | 4 related classes/interfaces (`extends`/`implements`), known `LCOM4` (1 vs 2) & `WMC`, functions at exact CC (10/15/20/25), cognitive (15/30), LOC (15/50/300), nesting (4/6), params (3/4/7) | Boundary precision of `RL-MET-01..14` and `SM-*` rules; DG-06 Class diagram availability and rendering |
| `F18` | `react-next-relationships` | JSX `renders`, custom `uses_hook`, `createContext`/`useContext`, cross-file `calls`, `"use server"` actions, `fetch('/api/users/${id}')` (matched + unmatched + `rewrites()` estimated) | `RL-EDGE-05..11` precision, `is_estimated` flagging when `rewrites()` exists, DG-04, DG-07, DG-11, DG-12 |
| `F19` | `duplication-and-ts-hygiene` | 25-line / 140-token duplicated block across 2 files; planted `any`, `@ts-ignore`, `@ts-expect-error`, `!` assertions; `strict: false` | `jscpd` clone ratio (`RL-MET-15`, `SM-DUP-*`) and TS hygiene counters (`RL-MET-16`, `SM-TS-*`) |
| `F20` | `unsupported-repos-suite` | Sub-fixtures: `20a` plain React+Vite (`NOT_NEXTJS`), `20b` JS-mostly Next.js (`TS_NOT_PRIMARY`), `20c` no TS (`NOT_TYPESCRIPT`), `20d` empty (`REPO_EMPTY`) | 100% pre-job rejection with descriptive reason codes (`RL-VAL-01..09`, `SEC-6`, `ER-05`) |
| `F21` | `two-commit-evolution` | Git bundle with Commit A (base) and Commit B (head): +2 files, −1 file, 2 modified files, +1 violation, −1 resolved violation, 1 broken cycle, +1 Prisma model | `graph_diffs` (`RL-CMP-02..05`) and DG-01/02/03/08/09/10 comparison colours & summary counts |
| `F22` | `incompatible-snapshots` | Two stored snapshots of the same repo with differing `extractor_version` / `config_hash` | `RL-CMP-01` marks comparison `incompatible`, blocks diff rendering, offers reanalysis |
| `B1`–`B3` | `bench-100`, `bench-300`, `bench-500` | Real-world Next.js + TS snapshots of ~100, ~300, and ≤ 500 source files | `PER-3` (≤ 120 s static analysis) and `PER-4` (≤ 30 s graph construction) |

---

## 9.2 Module 1 test cases

### Unit tests (`TC-M1-U-*`)
| ID | Target | Input / scenario | Expected result |
|---|---|---|---|
| `TC-M1-U-01` | Email & password validator | Password `< 10` chars, missing digit, missing letter, `> 72` bytes, invalid email | Rejected with field-specific descriptive error (`RL-AUTH-02`, `UI-5`) |
| `TC-M1-U-02` | Username validator | `< 3` chars, `> 30` chars, uppercase/spaces, leading `-`, reserved words (`admin`, `api`, `login`) | Rejected (`RL-PROF-01`) |
| `TC-M1-U-03` | Category enum validator | `student`, `developer`, `recruiter` vs `system_admin`, `""`, `null` | Only the 3 standard categories accepted (`RL-AUTH-04`, `FR1.7`) |
| `TC-M1-U-04` | Profile sanitizer & URL check | Bio `> 500` chars, `javascript:alert(1)` website URL, `> 30` skills, duplicate case-variant skills | Rejected or normalized to deduplicated plain text (`RL-PROF-02`, `SECR-33`) |

### Integration & RLS tests (`TC-M1-I-*`)
| ID | Target | Scenario | Expected result |
|---|---|---|---|
| `TC-M1-I-01` | Registration & trigger | Create user via Auth with `category='student'` | `profiles` row created with `account_status='active'`, `profile_visibility='private'`, `onboarding_completed=false` |
| `TC-M1-I-02` | Duplicate email | Register second account with existing email (different case) | Rejected without creating duplicate user (`FR1.1`) |
| `TC-M1-I-03` | Category immutability | Authenticated user attempts `UPDATE profiles SET category='developer'` after onboarding | Blocked by DB trigger & API (`RL-PROF-03`) |
| `TC-M1-I-04` | Valid credentials sign-in | Confirmed user signs in with valid email/password | Session established, `auth_events` records `signin_ok` (`FR1.2`) |
| `TC-M1-I-05` | Non-enumerating auth failure | Sign-in with wrong password vs non-existent email | Identical generic message `"Invalid email or password"`, HTTP 401, no session (`FR1.4`, `SECR-03`) |
| `TC-M1-I-06` | Brute-force rate limit | 6 failed sign-in attempts within 15 min for same email+IP | 6th attempt blocked with 15-min cooldown (`RL-AUTH-07`, `SECR-03`) |
| `TC-M1-I-07` | OAuth denial callback | Callback hit with `?error=access_denied` | No session created; redirect to login with clear message; `oauth_denied` logged (`ER-02`, `FR1.4`) |
| `TC-M1-I-08` | Server JWT verification | Protected route verifies session via `supabase.auth.getUser()` | Succeeds only with live valid token (`RL-AUTH-08`, `SECR-04`) |
| `TC-M1-I-09` | Sign-out revocation | Call sign-out (`local` and `global`), then replay previous access/refresh cookies against protected API | HTTP 401 rejected (`FR1.6`, `SEC-4`, `SECR-05`) |
| `TC-M1-I-10` | Expired JWT rejection | Present expired JWT to 5 representative API endpoints | 100% return HTTP 401 (`SEC-4`, `SECR-05`) |
| `TC-M1-I-11` | Tampered/wrong-aud JWT | Present modified payload, bad signature, or foreign-project JWT | 100% return HTTP 401 (`SEC-4`, `SECR-05`) |
| `TC-M1-I-12` | Password reset lifecycle | Request reset (existing & non-existing email), consume token once, replay token, test older session | Non-enumerating response; replay fails; prior sessions revoked (`FR1.5`, `SECR-06`) |
| `TC-M1-I-13` | University constraint | `developer` or `recruiter` attempts to set `university_id`; `student` sets `affiliation_verified=true` | Both rejected by DB `CHECK` constraint (`FR2.5`, `CON-15`) |
| `TC-M1-I-14` | Password non-leakage | Execute sign-up, sign-in failure, and password reset; scan all logs and `auth_events` | Zero occurrences of raw or partial password (`SECR-01`, `SEC-3`) |
| `TC-M1-I-15` | Disabled account block | Service role sets `account_status='disabled'`; user calls protected API and RLS query | `current_user_active()` returns false; RLS returns 0 rows; proxy redirects to blocked page (`SECR-07`) |
| `TC-M1-I-16` | Privilege escalation guard | Sign up passing `raw_user_meta_data: { role: 'system_admin', account_status: 'active' }`; try `INSERT INTO user_roles` | Trigger ignores metadata; `user_roles` insert denied (`SECR-08`) |
| `TC-M1-I-17` | Cross-user profile RLS | User A executes `UPDATE` / `SELECT` on User B's private `profiles` row directly via Supabase client | 0 rows affected / returned (`SEC-2`) |
| `TC-M1-I-18` | Profile API ID tampering | User A sends `PATCH /api/profile` with `{ id: userB.id, bio: 'hacked' }` | Server ignores body ID or rejects; User B untouched (`SEC-2`) |
| `TC-M1-I-19` | Public profile field toggles | Toggle `profile_visibility` and `share_university`, `share_github`, `share_skills` across all 8 combinations | `/u/[username]` and `public_profiles` view return 404 when private, and only opted-in fields when public (`FR2.6`, `SEC-7`) |
| `TC-M1-I-20` | Leaderboard opt-in rules | Student & Developer toggle `leaderboard_opt_in` on/off; Recruiter sends `leaderboard_opt_in=true` | Student/Developer succeed; Recruiter rejected HTTP 403 `RECRUITER_NOT_ELIGIBLE` and blocked by DB `CHECK` (`FR2.7`, `ER-24`, `SEC-7`) |

### End-to-end tests (`TC-M1-E-*`)
| ID | Workflow | Expected result |
|---|---|---|
| `TC-M1-E-01` | Email registration → email verification link → onboarding (username + Student + university + Connect GitHub prompt skip) → profile edit → sign out | Full browser flow completes; profile persisted; subsequent protected visit redirects to `/login` |
| `TC-M1-E-02` | Unverified user attempts to navigate directly to `/repositories` or `/settings/profile` | Redirected to `/verify-email` notice (`SECR-02`) |
| `TC-M1-E-03` | "Continue with GitHub" new user → callback → forced category selection → reaches `/repositories` | Session established (`ER-01`); user cannot bypass category selection (`FR1.7`) |

---

## 9.3 Module 2 test cases

### Unit tests (`TC-M2-U-*`)
| ID | Target | Input / scenario | Expected result |
|---|---|---|---|
| `TC-M2-U-01` | GitHub URL parser | 25 URL variants: standard, `.git`, `/tree/main`, trailing slash, non-GitHub host, HTTP, `javascript:`, missing repo, SQLi characters | Valid URLs normalize to `{owner, name}`; invalid ones return `INVALID_URL` + descriptive hint (`RL-VAL-01`, `USE-3`) |
| `TC-M2-U-02` | AES-256-GCM token crypto | Encrypt/decrypt token, tamper 1 bit of ciphertext/authTag/IV, decrypt with wrong key version | Valid round-trip exact; tampered or wrong-key throws auth error (`RL-GH-04`, `SECR-15`) |
| `TC-M2-U-03` | Rate-limit header parser | `x-ratelimit-remaining: 0`, `retry-after: 45`, secondary 403 abuse message, 502 transient | Classified accurately as `GITHUB_RATE_LIMITED` / `GITHUB_UNAVAILABLE` with `is_retriable=true` and wait duration (`RL-GH-08`) |
| `TC-M2-U-04` | Tarball path safety filter | Entries containing `../../etc/passwd`, absolute `/tmp/x`, symlink, 2 MB single `.ts` file, `node_modules/pkg/index.js` | Unsafe/excluded entries skipped with log; valid source/config extracted (`RL-SRC-03`, `SECR-36`) |

### Integration tests (`TC-M2-I-*`)
| ID | Target | Scenario | Expected result |
|---|---|---|---|
| `TC-M2-I-01` | Connect OAuth & CSRF state | Valid connect callback vs missing/expired/mismatched `state` cookie | Valid stores encrypted token (`scopes=['read:user']`); invalid rejected HTTP 400 (`RL-GH-01..02`, `SECR-12`) |
| `TC-M2-I-02` | Private scope upgrade | Consent screen → re-auth with `read:user repo` → verify `X-OAuth-Scopes` | `private_access_granted = true` only after confirmed scope (`RL-GH-05`, `CON-10`) |
| `TC-M2-I-03` | Disconnect preservation | Complete an analysis, then disconnect GitHub | Grant revoked at mock GitHub, ciphertext deleted, status `disconnected`, existing snapshots remain intact (`FR2.4`, `RL-GH-06`) |
| `TC-M2-I-04` | 1:1 GitHub account binding | User B attempts to connect a GitHub account already linked to User A | Rejected `GITHUB_ALREADY_LINKED`; token discarded (`RL-GH-03`, `SECR-13`) |
| `TC-M2-I-05` | 40-case validation suite | Run 40 import requests covering `F01`, `F11`, `F12`, `F20a–d`, private without scope, inaccessible, > 3 000 files, malformed URLs | 100% validated before job creation; 0 jobs created for rejected cases (`SEC-6`, `FR4.3`, `ER-04/05`) |
| `TC-M2-I-06` | Non-existence vs no-access parity | Submit non-existent repo vs private repo owned by someone else | Identical `REPO_NOT_FOUND_OR_INACCESSIBLE` response (`SECR-20`) |
| `TC-M2-I-07` | Commit pinning & branches | List branches/commits; queue analysis on branch `main`; mock remote `main` advancing before worker runs | Job & snapshot remain pinned to original 40-hex commit SHA (`RL-SRC-01`) |
| `TC-M2-I-08` | Duplicate active job guard | Two concurrent `POST /analyses` for same `(repository_id, commit_sha)` while `pending`/`processing` | Second request returns existing job; partial unique index prevents duplicate (`M2-F29`, `EC-27`) |
| `TC-M2-I-09` | Reanalysis immutability | Completed snapshot S1 exists; trigger reanalysis J2 that fails mid-retrieval | S1 remains 100% intact and queryable; J2 marked `failed` (`FR4.8`, `ER-23`, `REL-2`) |
| `TC-M2-I-10` | Concurrent worker claiming | 3 workers poll `claim_next_job()` simultaneously on 5 pending jobs | Each job claimed once (`SKIP LOCKED`), zero double-execution (`M2-F27`) |
| `TC-M2-I-11` | Crash & stale heartbeat recovery | Kill worker process while job is `processing`; advance clock past 120 s stale threshold | Reaper resets job to `pending` (`attempt=2`), temp dir cleaned, next worker finishes cleanly (`REL-5`, `EC-28`) |
| `TC-M2-I-12` | Transient GitHub error & retry | Simulate 20 transient GitHub API errors (429, 502, 503, timeout, primary rate limit) | ≥ 95% (target 100%) transition cleanly to retriable state without partial snapshots (`REL-6`, `CI-8`) |
| `TC-M2-I-13` | Revoked token mid-use | Mock GitHub returning 401 during retrieval | Connection marked `revoked`, job fails with `GITHUB_AUTH_REVOKED`, UI prompts reconnect (`RL-GH-07`, `EC-14`) |
| `TC-M2-I-14` | Redirect header stripping | Tarball endpoint returns 302 redirect to `codeload.github.com` | `Authorization` header is NOT forwarded to redirect host (`RL-GH-09`, `SEC-3`) |
| `TC-M2-I-15` | Two-commit comparison creation | Select `base_sha` and `head_sha` (1 already analyzed, 1 unanalyzed); also test `base == head` | `base == head` rejected; valid pair creates `commit_comparisons` row and queues missing analysis (`M2-F23`) |
| `TC-M2-I-16` | Quotas & size limits | Exceed 2 concurrent jobs or 150 MB tarball cap | Rejected with `QUOTA_EXCEEDED` / `ARCHIVE_TOO_LARGE`; temp dir deleted (`M2-F26`, `M2-F28`) |
| `TC-M2-I-17` | Archive & hard delete | Archive repository, restore it, then execute `delete_repository_data()` | Archive hides from default list; hard delete removes repo, jobs, snapshots, and Storage exports for owner only (`M2-F22`) |
| `TC-M2-I-18` | Token column privilege block | Authenticated client queries `SELECT access_token_enc FROM github_connections` | Permission denied by Postgres column privileges & RLS (`SECR-16`) |
| `TC-M2-I-19` | Metadata latency (`PER-2`) | 40 metadata/branch fetch calls against mock/live GitHub without throttling | ≥ 95% complete in ≤ 5 seconds (`PER-2`) |
| `TC-M2-I-20` | Cross-user repository & job RLS | User B queries/modifies User A's `repositories`, `analysis_jobs`, `commit_comparisons` | 100% denied (`SEC-1`) |

### End-to-end tests (`TC-M2-E-*`)
| ID | Workflow | Expected result |
|---|---|---|
| `TC-M2-E-01` | Connect GitHub → browse accessible repos → select supported Next.js+TS repo → pick branch/commit → click Analyze → observe live status badge `pending → processing → completed` | Job transitions live via Realtime/polling; repository appears in imported history (`FR4.1–4.7`) |
| `TC-M2-E-02` | Paste invalid URL, then paste non-Next.js repo URL | Descriptive inline error for bad URL (`USE-3`); structured rejection banner (`NOT_NEXTJS`) stored in history (`FR4.9`) |

---

## 9.4 Module 3 test cases

### Unit tests (`TC-M3-U-*`)
| ID | Target | Fixture / scenario | Expected result |
|---|---|---|---|
| `TC-M3-U-01` | File discovery & exclusions | `F15`, `F09` | Only supported extensions included; `node_modules`, `.next`, `*.d.ts`, minified, `@generated` excluded; tests/configs flagged; `< 15` sets `too_small` (`RL-DISC`) |
| `TC-M3-U-02` | `tsconfig` & monorepo resolver | `F10`, `F11`, `F12` | `extends`, `baseUrl`, `paths`, and cross-workspace imports resolve to exact repo-relative POSIX paths; dual routers detected |
| `TC-M3-U-03` | LOC & comment density | `F01`, `F17` | `loc`, `sloc`, `comment`, `blank`, `comment_ratio` match `cloc` goldens 100% (`RL-MET-01`, `RL-MET-07`) |
| `TC-M3-U-04` | Cyclomatic & cognitive complexity | `F17` functions | Exact match with pinned ESLint `complexity` and `eslint-plugin-sonarjs` across all control-flow constructs (`RL-MET-02..03`) |
| `TC-M3-U-05` | Structure, Halstead & MI | `F17` | Nesting, params, statements, callbacks, Halstead `V/D/E`, and Visual Studio `MI` match hand-calculated values within `±0.01` (`RL-MET-04..06`) |
| `TC-M3-U-06` | TS hygiene & React/Next facts | `F18`, `F19` | Exact counts of `any`, `@ts-ignore`, `@ts-expect-error`, `!`, `strict`, directives, hooks used, and component props (`RL-MET-16`) |
| `TC-M3-U-07` | Code smell rule boundaries | `F17`, `F19` | Every `SM-*` rule triggers at `threshold + 1` with expected severity & citation, and does not trigger at `threshold` (`RL-SMELL`) |
| `TC-M3-U-08` | Coupling, cohesion, depth, debt | `F01`, `F03`, `F17` | `fan_in`, `fan_out`, `I`, `CBO`, `LCOM4`, folder cohesion proxy, `WMC`, `A`, `D`, `depth_from_entry`, and estimated `TDR` match goldens |
| `TC-M3-U-09` | Duplication & schema parsers | `F05`, `F19` | `jscpd` clone ratio matches expected; Prisma, Drizzle, SQL, TypeORM, Sequelize, Mongoose yield expected entities/fields/PK/FK/relations |

### Integration tests (`TC-M3-I-*`)
| ID | Target | Scenario | Expected result |
|---|---|---|---|
| `TC-M3-I-01` | Parse-failure isolation | Run full M3 pipeline on `F16` (1 corrupted file) vs repo with 40% corrupted files | `F16` succeeds with `parse_failure_count=1` and `PARSE_FAILED` warn event; 40% corrupted fails job with `TOO_MANY_PARSE_FAILURES` (`RL-PARSE-02`) |
| `TC-M3-I-02` | Atomic persistence & immutability | Inject DB error mid-persist; attempt `UPDATE`/`DELETE` on committed `file_metrics` & `findings` | Failed persist rolls back 100% of rows; `UPDATE`/`DELETE` blocked by immutability trigger (`RL-STORE-01..02`) |
| `TC-M3-I-03` | Live source evidence endpoint | Owner requests ≤ 80-line snippet for finding vs > 80 lines vs path outside snapshot vs User B request | Owner gets exact lines (`Cache-Control: no-store`), nothing written to DB; out-of-snapshot path 400; User B 403 (`M3-F38`, `SEC-1`) |
| `TC-M3-I-04` | Benchmark performance (`PER-3`) | Execute static analysis 10 times across `B1`–`B3` (up to 500 files) on reference host | ≥ 90% complete within 120 seconds (`PER-3`) |

### End-to-end tests (`TC-M3-E-*`)
| ID | Workflow | Expected result |
|---|---|---|
| `TC-M3-E-01` | Open completed analysis → Metrics tab → sort by Cyclomatic Complexity → filter by layer/test → open file drawer → switch to Findings tab → click finding source evidence | Summary cards, table filters, file metrics drawer, and live source snippet match stored snapshot (`FR5.3–5.8`, `USE-4`) |

---

## 9.5 Module 4 test cases

### Unit tests (`TC-M4-U-*`)
| ID | Target | Fixture / scenario | Expected result |
|---|---|---|---|
| `TC-M4-U-01` | Node flags, roles & zones | `F04`, `F12`, `F13` | `is_barrel`, `is_entry_point`, `directive`, 12 Next.js roles, and fixpoint `execution_zone` match expected (`RL-NODE-01..08`) |
| `TC-M4-U-02` | 14 dependency edge types & merge | `F01`, `F05`, `F13`, `F14`, `F18` | Exact edge set, summed `weight` on duplicates, truncated sorted `evidence` (≤ 20), barrel effective vs factual hops (`RL-EDGE-01..17`) |
| `TC-M4-U-03` | Unresolved containment | `F10`, `F14`, `F18` | Non-literal `import()`, unmatched `/api/missing`, broken alias land in `graph_unresolved` and NEVER appear in `graph_edges` |
| `TC-M4-U-04` | Layer assignment & conflicts | `F01`, `F02`, conflict cases | Priority `Content → Role → Folder`, JSX+DB → `presentation`, conflict fallback, `layer_confidence` & `layer_reason` exact (`RL-LAYER`) |
| `TC-M4-U-05` | Layer violation matrix & rules | `F01`, `F02`, feature-internals & mixed-handler cases | `F01` has 0 violations; `CLIENT_DB_ACCESS`, `PRES_DB_DIRECT`, `DATA_TO_PRES`, `LOGIC_TO_PRES`, `MIXED_HANDLER`, `FEATURE_INTERNALS`, `SHARED_UP` fire with exact severities & scores (`RL-VIOL`) |
| `TC-M4-U-06` | Node features & normalization | `F01`, single-file edge case | 89 features (`NF-01..89`), zero `NaN`/`Inf`, P/Z/B normalization bounds `[0,1]` / `[-5,5]` exact (`RL-FEAT-02`) |
| `TC-M4-U-07` | Whole-graph analysis & findings | `F01`, `F03`, `F13` | SCC cycles, PageRank, betweenness, hubs, god modules, dead files (entry points excluded), Louvain modularity, `RV-01..55`, `AR-*` findings exact (`RL-GRAPH`) |
| `TC-M4-U-08` | Graph diff & compatibility | `F21`, `F22` | `F21` node/edge/violation/cycle diffs exact; `F22` flagged `compatible = false` with reason (`RL-CMP`) |

### Integration tests (`TC-M4-I-*`)
| ID | Target | Scenario | Expected result |
|---|---|---|---|
| `TC-M4-I-01..11` | Worker ↔ `graph-service` pipeline | Full extraction → `graph-service` → integrity check → atomic DB + Storage persist across `F01`–`F11` | `graph_snapshots`, `graph_nodes`, `graph_edges`, `graph_cycles`, `graph_unresolved`, and Storage `gnn_export.json.gz` valid against JSON Schemas (`ER-08`, `ER-09`) |
| `TC-M4-I-12` | Graph determinism (`graph_hash`) | Analyze `F01`, `F11`, and `F18` three times each in shuffled filesystem read order | All 3 runs per fixture produce byte-identical `graph_hash` and `gnn_export_sha256` (`RL-GRAPH-11`) |
| `TC-M4-I-13` | `dependency-cruiser` cross-check | Compare extracted import edges against `dependency-cruiser` on `F01`–`F14` | 0 unexplained mismatches; expected differences (`barrel_attribution`, `inferred_type_only`) categorized in `depcruise_report` (`RL-EDGE-18`) |
| `TC-M4-I-14` | Integrity failure rollback | Inject dangling edge target in `graph-service` response | Validator rejects with `GRAPH_INVALID`; job marked `failed`; zero partial graph rows visible (`RL-GRAPH-12`) |
| `TC-M4-I-15` | Cross-user graph & Storage RLS | User B attempts to read User A's `graph_*` tables and `graph-exports` Storage bucket | 100% denied (`SEC-1`) |
| `TC-M4-I-16` | Graph build latency (`PER-4`) | Run graph construction 10 times on `B1`–`B3` (≤ 500 files) once M3 extraction is ready | ≥ 90% complete within 30 seconds (`PER-4`) |

### End-to-end tests (`TC-M4-E-*`)
| ID | Workflow | Expected result |
|---|---|---|
| `TC-M4-E-01` | Open Graph tab → pan/zoom → click violating edge → verify reason & file:line evidence in Edge Inspector → click node → verify layer, metrics & incoming/outgoing edges in Node Inspector | Interactive `GraphCanvas` renders layer colours, red violation edges, and cycle outlines accurately (`FR6.3`, `FR6.6`, `FR6.7`) |

---

## 9.6 Module 5 test cases

### Unit tests (`TC-M5-U-*`)
| ID | Target | Fixture / scenario | Expected result |
|---|---|---|---|
| `TC-M5-U-01` | Availability engine (`DG-01..12`) | `F01`–`F07`, `F18` | Every available/unavailable/needs_input decision and reason code matches `PROP-1` (`F06` → `NO_SCHEMA_EVIDENCE`, `F07` → `FEWER_THAN_3_RELATED_CLASSES`, `F20a`/routerless → `NO_ROUTER_STRUCTURE`, `F01` cycles → `result=none_found`) |
| `TC-M5-U-02` | Evidence verifier (`M5-F39`) | Valid `DG-01..12` definitions vs mutated definition containing 1 invented node or unresolved edge | Valid pass 100%; mutated definition rejected before caching or rendering (`DR-D1`) |
| `TC-M5-U-03` | 150-node cap & grouping | `F08` (220 files) | Output ≤ 150 visible nodes, grouped by folder/community, aggregate weights = sum of underlying edges, truncation note present (`FG-03..07`) |
| `TC-M5-U-04` | Highlighting, sizing & legend | `F02`, `F03`, `F08` | Cycle red outlines, severity-scaled red violation edges, hub sizing + `★`, god `G` badge, dead dashed/faded style, complete legend items (`§6.7`) |
| `TC-M5-U-05` | Deterministic layout & SVG | Run `DG-01..12` 3 times on `F01`, `F04`, `F05` | Identical node coordinates, `definition_hash`, and SVG output across runs (`DR-D3`) |
| `TC-M5-U-06` | Comparison overlay builder | `F21` vs `F22` | `F21` assigns green/red/orange/faded + `✚/✖/✎` badges and exact summary counts; `F22` returns `incompatible` (`CMP-01..06`) |

### Integration tests (`TC-M5-I-*`)
| ID | Target | Scenario | Expected result |
|---|---|---|---|
| `TC-M5-I-01..12` | Builders `DG-01` through `DG-12` | Request each diagram type via `/api/diagrams` against its target fixture | Stored `diagram_definitions` row validates against `diagram` v1 schema, passes evidence verifier, and never mutates `graph_*` tables |
| `TC-M5-I-13` | Export formats & secret scan | Export SVG, PNG, Mermaid, DOT on `F01`/`F05`; inject `ghp_CANARY…` into a label to test scanner | Valid exports parse cleanly (XML/PNG header/`mmdc`/`dot -Tsvg`) and include legend + repo + commit + date; canary triggers HTTP 500 `EXPORT_BLOCKED` (`EXP-01..04`, `SEC-3`) |
| `TC-M5-I-14` | Diagram & export RLS | User B requests `/api/diagrams` or `/api/diagrams/[id]/export` for User A's private repo snapshot | HTTP 403 / 0 rows (`SEC-1`, `EXP-05`) |
| `TC-M5-I-15` | Cache hit & snapshot isolation | Request same `(snapshot, type, options)` twice; then create new reanalysis snapshot | Second call hits immutable cache; new snapshot generates fresh definition without overwriting prior snapshot's diagrams (`ST-02..04`) |

### End-to-end tests (`TC-M5-E-*`)
| ID | Workflow | Expected result |
|---|---|---|
| `TC-M5-E-01` | Diagrams tab → switch across Wave-1 & Wave-2 diagrams → toggle detail level & filters → expand a folder group → search node & focus 2-hop neighbourhood → highlight shortest path → download SVG & PNG | No graph rebuild triggered; truncation/filter notes update live; downloaded files open with legend and commit metadata (`FR6.4`, `FR6.5`, `FR6.8`, `FR6.9`) |
| `TC-M5-E-02` | Compare page → select Commit A & Commit B of `F21` → view Layered & Dependency comparison overlays and side summary | Added/removed/modified colours, new/resolved violations, and broken cycle match `F21` golden (`M5-F34..F37`) |

---

## 9.7 Cross-cutting security tests

| ID | Requirement | Test procedure | Pass criterion |
|---|---|---|---|
| `TC-SEC-01` | `SEC-3` | Inject canary GitHub token `ghp_CANARY987654321` into mock OAuth failure, GitHub 500, tarball failure, parse failure, and graph-service failure | 0 occurrences of `ghp_CANARY` in HTTP responses, client-readable DB columns, or application logs |
| `TC-SEC-02` | `SEC-3` | Export SVG, PNG metadata, Mermaid, DOT, and findings JSON on private fixture containing secret-like string in source comments | 0 source code lines or secret tokens appear in any export (`RL-SEC-04`) |
| `TC-SEC-03` | `SEC-1`, `SEC-2` | Automated pgTAP + API matrix: `{anon, userA, userB, disabledUser}` × `{SELECT, INSERT, UPDATE, DELETE}` across every `public.*` table and Storage bucket | 100% conformance with `DATABASE_SCHEMA.md §6` |
| `TC-SEC-04` | `SECR-34` (SSRF) | Submit `http://169.254.169.254/...`, `http://localhost:8000/...`, `https://evil.example/owner/repo` to import endpoint | 100% rejected by URL parser before any network request |
| `TC-SEC-05` | `SECR-33` (XSS) | Repository with `<script>alert(1)</script>` in commit message, bio, file/folder name, and diagram export labels | Escaped in DOM, SVG XML, and Mermaid output; CSP blocks inline execution |
| `TC-SEC-06` | `SEC-5` readiness | Query all unauthenticated / public views (`public_profiles`, anon REST endpoints) after analyzing a private repository | Zero repository names, file paths, metrics, or snapshots exposed publicly |

---

## 9.8 Reference-tool, determinism and evidence validation

1. **Reference-tool parity harness (`T-M3-17`, runs in CI):**
   - **LOC:** compared against `cloc` on `F01`, `F15`, `F17` (tolerance: 0 lines difference on non-skipped files).
   - **Cyclomatic complexity:** compared function-by-function against ESLint v9 `complexity` rule on `F01` and `F17` (tolerance: 0 difference).
   - **Cognitive complexity:** compared function-by-function against `eslint-plugin-sonarjs` `cognitive-complexity` on `F01` and `F17` (tolerance: 0 difference).
   - **Import graph:** compared file-by-file against `dependency-cruiser` v17 on `F01`–`F14` (tolerance: 0 uncategorized differences; barrel and inferred type-only differences explicitly accounted for).
2. **Determinism gate (`TC-M4-I-12`, `TC-M5-U-05`):**
   - Running extraction, graph construction, GNN export, and all 12 diagram generators 3 consecutive times on the same commit produces identical `graph_hash`, `gnn_export_sha256`, `definition_hash`, and SVG bytes.
3. **Zero-hallucination evidence check (`M5-F39`):**
   - Executed automatically on every generated diagram in production and test: asserts `nodes[].source_ids ⊆ snapshot` and `edges[].underlying_edge_ids ⊆ snapshot_verified_edges`.

---

## 9.9 Measurable SRS acceptance criteria

| SRS ID | Target applied in Phase 1 | Verification method |
|---|---|---|
| `REL-1` | ≥ 95% of valid repository analysis jobs complete without unhandled failure under test workload | Batch run of 25 valid repositories/commits (`F01`–`F19` + 6 real OSS Next.js repos) |
| `REL-2` | 100% of previously completed analysis records preserved when subsequent reanalysis fails | `TC-M2-I-09` induced-failure reanalysis suite |
| `REL-3` | ≥ 99% of induced detectable processing failures record `failed` status + diagnostic info | Fault-injection suite across all 8 pipeline stages (20 induced faults) |
| `REL-5` | 0 committed results lost on controlled worker restart; in-flight job recovers cleanly | `TC-M2-I-11` worker kill & restart test |
| `REL-6` | ≥ 95% of simulated transient GitHub API errors transition to retriable failure state | `TC-M2-I-12` transient error simulation |
| `PER-1` *(shell adaptation)* | ≥ 95% of authenticated repository-list ("dashboard-lite") requests complete within 4 s at 20 concurrent users | k6 / Playwright concurrent load script against local Docker deployment |
| `PER-2` | ≥ 95% of repository metadata retrieval requests complete within 5 s (excl. GitHub throttling) | `TC-M2-I-19` timed API benchmark |
| `PER-3` | ≥ 90% of static analysis jobs for benchmark repos ≤ 500 source files complete within 120 s | `TC-M3-I-04` timed runs on `B1`–`B3` recorded via `stage_timings` |
| `PER-4` | ≥ 90% of dependency graph construction jobs for benchmark repos ≤ 500 files complete within 30 s after M3 extraction | `TC-M4-I-16` timed runs on `B1`–`B3` recorded via `stage_timings` |
| `PER-6` *(snapshot adaptation)* | ≥ 95% of requests to retrieve completed snapshot metrics/graph summary complete within 3 s at 20 concurrent users | Concurrent read benchmark on `B3` completed snapshot |
| `SEC-1..4`, `6..7` | 100% pass rate on access-control, profile authz, token non-leakage, session validation, import validation, and visibility tests | `TC-M1-I-*`, `TC-M2-I-*`, `TC-M4-I-15`, `TC-M5-I-14`, `TC-SEC-01..06` |
| `USE-1` | ≥ 80% (≥ 4 of 5) first-time undergraduate testers import a supported GitHub repo and start analysis unaided | Moderated usability test protocol (`T-X-01`) |
| `USE-3` | 100% of invalid repository URLs in validation suite show descriptive messages | `TC-M2-U-01` & `TC-M2-E-02` |
| `USE-4` | ≥ 80% (≥ 4 of 5) testers locate a file's complexity metric and source reference unaided | Moderated usability test protocol (`T-X-01`) |
| `USE-5`, `USE-6` | 100% of interactive controls have accessible names; 100% of essential workflows keyboard-navigable | `axe-core` automated Playwright audit + manual keyboard-only walkthrough (`T-X-01`) |
| `UI-4`, `UI-6`, `UI-11`, `UI-12` | Usable at ≥ 1280 px (and responsive down to 360 px); visible job status badges; consistent snapshot selector; async loading states | Playwright viewport & state assertions |


---

## 9.10 Module 13 test cases (Platform Administration)

Live-DB script `scripts/test-module13-db.mjs` (added to `npm run db:test`) uses real Supabase users: `admin`, `disabledAdmin`, `userA`, `userB`, `disabledUser`, `anon`. Perf rows are synthetic and removed afterwards. Specification: [ADMIN_SPECIFICATION.md](ADMIN_SPECIFICATION.md).

### Unit tests (`TC-M13-U-*`)
| ID | Target | Scenario | Expected result |
|---|---|---|---|
| `TC-M13-U-01` | `requireAdmin()` | anon / non-admin / disabled admin / admin (mocked RPC) | only admin passes; page → 404, API → 403 `ADMIN_FORBIDDEN` |
| `TC-M13-U-02` | Reason/status validators | missing code, unknown code, text 9/10/500/501 chars, control chars, same status | rejected/accepted exactly per `RL-ADM-06` |
| `TC-M13-U-03` | `maskEmail()` | `alice@x.com`, 1-char local, plus-addressing, uppercase | `al***@x.com`, `a***@…`; domain preserved |
| `TC-M13-U-04` | Worker sanitizer (steps 1–8) | canaries: `ghp_`, `github_pat_`, `sb_secret_`, `gsk_`, JWT, `postgresql://u:p@h/db`, PEM, `AKIA…`, `sk_live_…`, random 32-char token, e-mail, IP, Windows/Linux temp paths | 0 occurrences; paths normalized; caps enforced; `redaction.rules_hit>0` |
| `TC-M13-U-05` | Source-like detector + parse-family rule | 3-line code block, one 400-char minified line, prose with a semicolon, TS error quoting source | code replaced; prose kept; parser message text dropped, code+path+line kept |
| `TC-M13-U-06` | Payload guard | diagnostic containing canary / source block / clean text; forced guard exception | field replaced + `guard_filtered`; clean text unchanged; exception ⇒ diagnostic omitted |
| `TC-M13-U-07` | CSV exporter | cells `=1+1`, `+cmd`, `-2`, `@SUM`, tab, quotes, commas, newlines | neutralised with leading `'`, RFC-4180 escaping |
| `TC-M13-U-08` | Health/flag calculators | heartbeat 119/121 s, running 14/16 min, pending 9/11 min, failure rate 29 %/31 % over 9/10 jobs, no heartbeat 120 s | flags and `healthy/degraded/down` per `RL-ADM-13/14` |
| `TC-M13-U-09` | Repo label masker | public, private, long names | `owner/name` vs `private · <id8>` |
| `TC-M13-U-10` | `job_diagnostic/1` validator | unknown key, oversize, bad code, bad stage, absolute path, too many frames | rejected/trimmed per contract |

### Integration tests (`TC-M13-I-*`, live DB + route handlers)
| ID | Target | Scenario | Expected result |
|---|---|---|---|
| `TC-M13-I-01` | RPC authorization matrix | `{anon,userA,disabledUser,admin,disabledAdmin}` × all 13 `admin_*` RPCs; non-admin hits `/api/admin/*` | only active admin succeeds (`42501` otherwise); denied API calls create `auth_events.admin_access_denied` |
| `TC-M13-I-02` | No privilege broadening | admin JWT `SELECT` on `profiles`(others), `analysis_jobs`, `analysis_job_diagnostics`, `admin_audit_log`, `github_connections`; `pg_policies` diff; Realtime publication membership | admin sees **only** its own owner-scoped rows; no new policies; audit/diagnostics not published |
| `TC-M13-I-03` | DTO allow-lists | call list/detail/job RPCs, compare key sets with golden lists | exact keys; no bio/skills/website/avatar/ip/token/options/html_url |
| `TC-M13-I-04` | E-mail masking & reveal | list/detail/search by e-mail; reveal ×6 in a minute | masked everywhere; search never echoes; each reveal audited; 6th → 429 |
| `TC-M13-I-05` | Atomic disable | disable user with 2 pending + 1 processing job; then inject audit-insert failure | status `disabled`, pending → `failed/ACCOUNT_DISABLED` retriable, processing untouched, 1 audit row; on injected failure **nothing** changes |
| `TC-M13-I-06` | Guardrails | self, admin target, unknown id, bad reason, same status, concurrent calls | `ADMIN_SELF_ACTION_FORBIDDEN`, `ADMIN_TARGET_PROTECTED`, `ADMIN_TARGET_NOT_FOUND`, `ADMIN_REASON_*`, idempotent no-op, exactly one audit row |
| `TC-M13-I-07` | Disabled-user containment | after disable: user RLS reads, `get_my_account_status`, proxy redirect, `claim_next_job` | 0 rows, `disabled`, `/account-disabled`, job not claimed |
| `TC-M13-I-08` | Auth ban sync | success; mocked Auth API failure; retry endpoint | ban set/lifted; failure → `authSync:'failed'`, DB state kept; retry audited |
| `TC-M13-I-09` | Enable flow | enable previously disabled user | access restored; `ACCOUNT_DISABLED` jobs remain failed + retriable; audit row |
| `TC-M13-I-10` | Audit immutability & chain | UPDATE/DELETE/TRUNCATE as `postgres`/service role; verify chain; tamper after disabling trigger in test | blocked; `ok:true`; tamper ⇒ `first_bad_seq` reported |
| `TC-M13-I-11` | Role trigger & script | `INSERT/DELETE user_roles`; `grant-admin.mjs` on unverified/disabled/unknown/last admin | audit rows `source='sql'`; script refusals exact |
| `TC-M13-I-12` | Jobs/users filters, sort, paging, SQL-injection strings | seeded dataset (all statuses/stages/triggers) | counts/order exact; injection strings rejected `ADMIN_INVALID_FILTER` |
| `TC-M13-I-13` | Summary & analytics | known seeded durations/failures | counts, rates, p50/p90, stale/stuck, health = hand-computed goldens |
| `TC-M13-I-14` | **Canary leakage** | inject `ghp_CANARY…` + source block into retrieval 500, tarball failure, parse failure, graph failure, persist failure | 0 occurrences in diagnostics, events, admin responses, worker logs; ≥ 99 % induced failures have a diagnostic (`REL-3`) |
| `TC-M13-I-15` | Private repo masking | admin job list/detail for private + public repos | private shows `private · id8` only |
| `TC-M13-I-16` | API hardening | bad JSON, cross-origin POST, oversize, rate-limit bursts | safe `{code,message,requestId}`; 403/422/429 as specified |
| `TC-M13-I-17` | Caching headers | all `/api/admin/*` and `/admin/*` responses | `Cache-Control: no-store`, `noindex` |
| `TC-M13-I-18` | CSV export | 10 001 audit rows, hostile reasons | 10 000 rows + `X-Truncated`; neutralised; `audit_exported` row |

### End-to-end tests (`TC-M13-E-*`, Playwright)
| ID | Workflow | Expected result |
|---|---|---|
| `TC-M13-E-01` | Admin signs in → **Admin** nav → Users → search → open drawer → reveal e-mail → disable (reason + typed confirmation) → target user's next request shows *Account disabled* → admin enables → target regains access | each step visible; 3+ audit rows (reveal, disable, enable) in order; reason never shown to the user |
| `TC-M13-E-02` | Non-admin opens `/admin`, `/admin/users`, calls `/api/admin/users` | 404 pages, 403 JSON, no Admin nav item |
| `TC-M13-E-03` | Jobs: seeded pending/processing/failed → filter failed → open job detail → read timeline + diagnostic; simulate worker kill | live poll updates status; stale flag appears after 120 s; diagnostic shows no secrets; support summary copy contains only allowed fields |
| `TC-M13-E-04` | Axe + keyboard-only walkthrough of `SCR-10..15` incl. modal focus trap | 0 serious/critical axe issues; every action reachable by keyboard |
| `TC-M13-E-05` | Audit viewer filters, expand row, verify chain, export CSV | filtered rows correct; chain ✔; CSV opens safely |

### Cross-cutting security tests (extends §9.7)
| ID | Requirement | Procedure | Pass criterion |
|---|---|---|---|
| `TC-SEC-07` | `SEC-3` | canary token through every worker failure path then read via admin UI/API/CSV/support summary | 0 occurrences |
| `TC-SEC-08` | `SEC-1`, `SECR-57` | admin attempts to fetch snapshots, findings, evidence, secret-scan previews, github_connections, other users' profile free text via RPC/REST/route handlers | 100 % denied / not present |
| `TC-SEC-09` | `SEC-2`, `SECR-40` | sign-up with `role: system_admin` metadata; forged JWT claims; client-supplied `is_admin` | never grants admin; admin RPCs deny |

### Module 13 acceptance targets (extends §9.9)
| ID | Target | Method |
|---|---|---|
| `ADM-PER-1..5` | per [ADMIN_SPECIFICATION §13.17](ADMIN_SPECIFICATION.md) | seeded timing run + `EXPLAIN` |
| `REL-3` (ext.) | ≥ 99 % of induced worker failures leave a diagnostic row + `error` event | 20-fault injection across 8 stages |
| `SEC-1/3` (ext.) | 100 % on `TC-M13-I-01/02/14`, `TC-SEC-07..09` | scripts above |
| `USE-5/6` | 100 % accessible names / keyboard workflows on `SCR-10..15` | `TC-M13-E-04` |
