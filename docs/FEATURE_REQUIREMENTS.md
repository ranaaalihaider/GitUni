# 2. Feature List and Traceability

**Contents:** [1 Legend](#1-legend) · [2 Shell](#2-minimal-shell-sh) · [3 M1](#3-module-1) · [4 M2](#4-module-2) · [5 M3](#5-module-3) · [6 M4](#6-module-4) · [7 M5](#7-module-5) · [7a M13](#7a-module-13) · [8 Build sets](#8-build-sets) · [9 SRS traceability](#9-srs-traceability-matrix) · [10 Out-of-scope requirements](#10-requirements-out-of-scope)

## 1. Legend

- **Pri:** Must (SRS-mandated or core to the brief) · Should (strongly recommended, planned) · Could (planned last, drop only with supervisor agreement).
- **Set:** **FB** = first-build (Wave 1) · **ST** = stretch (Wave 2). *Both waves must finish inside Phase 1.*
- **Status** of every feature lives in the module tracker and `IMPLEMENTATION_PROGRESS.md`; this table is the specification only.
- `FE-n` = bullet *n* of the module in SRS §1.7.x. ER/FR/NFR IDs are from SRS §2.5–2.8.

## 2. Minimal shell (SH)

*Minimal shell, **not** Module 12.* Smallest UI that lets M1–M5 be used and demonstrated.

| ID | Name | Description | Pri | SRS | Set |
|---|---|---|---|---|---|
| P1-SH-F01 | App layout & navigation | Top bar + sidebar (Repositories, Settings, Compare) with auth-aware items; features needing permissions stay guarded | Must | FR3.6 (subset), UI-2 | FB |
| P1-SH-F02 | Landing/home page | Public home built from Stitch screen `node_3777899123899017934`; CTAs "Continue with GitHub", "Analyze a repository" | Must | UI-1/2/3; brief | FB |
| P1-SH-F03 | Repository list page ("dashboard-lite") | Repositories with status badges + New analysis button. Counts/summary cards/assessment summary are **not** built (M12) | Must | FR3.7 (subset), FR4.6 | FB |
| P1-SH-F04 | Analysis detail container | `/analyses/[id]` with header (repo, commit, status) and tabs | Must | FR3.5 (subset), UI-11 | FB |
| P1-SH-F05 | Results tabs | Metrics · Findings · Graph · Diagrams (content supplied by M3/M4/M5) | Must | UI-2 | FB |
| P1-SH-F06 | Global UI states | Loading skeletons, empty, error, toast, progress states for async operations | Must | UI-12, UI-5 | FB |
| P1-SH-F07 | Accessibility baseline | Labels/accessible names, focus order, keyboard navigation, contrast | Must | UI-9, USE-5, USE-6 | FB |
| P1-SH-F08 | Snapshot selector | Consistent repository + snapshot (commit) selector wherever results appear | Must | UI-11 | FB |
| P1-SH-F09 | Responsive layout | Fluid layouts 360 px → 1920 px; graph explorer optimized for ≥ 1024 px with a readable fallback | Must | UI-4 (+brief) | FB |
| P1-SH-F10 | Design-token package | Tailwind theme generated from Stitch tokens; shared UI primitives | Must | UI-3 | FB |
| P1-SH-F11 | Safe error pages | Error boundaries, 403/404, session-expired page; never show tokens/stack traces | Must | SEC-3, UI-5 | FB |

## 3. Module 1

*User Authentication, Role and Profile Management* — FR1.x, FR2.x.

| ID | Name | Description | Pri | SRS | Set |
|---|---|---|---|---|---|
| P1-M1-F01 | Email/password registration | Register with email, password, username, display name; client + server validation with descriptive errors | Must | FR1.1, FE-1, UI-5 | FB |
| P1-M1-F02 | Email uniqueness & verification | Unique email; verification email required before access to protected features | Must | FR1.1 BR | FB |
| P1-M1-F03 | Profile category at registration | Student / Developer / Recruiter chosen at sign-up; exactly one; server-validated; never client-trusted | Must | FR1.7, FE-2 | FB |
| P1-M1-F04 | Email/password sign-in | Authenticate valid credentials; generic failure message | Must | FR1.2 | FB |
| P1-M1-F05 | GitHub OAuth sign-in/sign-up | "Continue with GitHub" via Supabase Auth GitHub provider; session only after successful authorization | Must | FR1.3, ER-01, FE-1 | FB |
| P1-M1-F06 | Authentication failure handling | Denied/failed OAuth, bad credentials, expired links → clear message, no session, event logged | Must | FR1.4, ER-02 | FB |
| P1-M1-F07 | Password recovery | Reset link by email; ownership verified by link; non-enumerating response; sessions revoked after reset | Must | FR1.5 | FB |
| P1-M1-F08 | Sign-out | Sign out this device or all devices; terminated session cannot call protected routes | Must | FR1.6 | FB |
| P1-M1-F09 | Session lifecycle | Token refresh, expiry, tamper/expired/revoked rejection on every protected request (server-side verification) | Must | FR1.2 BR, SEC-4 | FB |
| P1-M1-F10 | Protected-route enforcement | Unauthenticated → login; unverified/onboarding-incomplete → onboarding; disabled account → blocked page | Must | FR1.2 BR, FE-5 | FB |
| P1-M1-F11 | Onboarding flow | Step 1 category (if missing, e.g. GitHub sign-up) → Step 2 **"Connect your GitHub account"** prompt (skippable, re-offered from settings and before first import) | Must | FR1.7, FR2.3; brief | FB |
| P1-M1-F12 | Access-role model | Profile category (Student/Developer/Recruiter) is separate from `system_admin` role; same general feature access for all categories; admin role never set by users | Must | FE-5, SRS §2.1 | FB |
| P1-M1-F13 | View profile | Username, account details, linked GitHub account, category, university (students) | Must | FR2.1 | FB |
| P1-M1-F14 | Edit profile | Display name, bio, professional details (headline, location, links), self-declared skills | Must | FR2.2, FE-3 | FB |
| P1-M1-F15 | Unique username | 3–30 chars, `[a-z0-9_-]`, case-insensitive unique, reserved names blocked | Must | FR2.1 | FB |
| P1-M1-F16 | GitHub link status on profile | Show connected GitHub login/avatar and Connect/Disconnect buttons (mechanics in M2-F01..F03) | Must | FR2.1, FR2.3, FR2.4 | FB |
| P1-M1-F17 | University affiliation | Students select from seeded list or add "Other"; always labelled *self-declared*; hidden for non-students | Must | FR2.5, FE-4, CON-15 | FB |
| P1-M1-F18 | Profile visibility | `private` (default) / `public` plus per-field share toggles (university, GitHub, skills) | Must | FR2.6, SEC-7 | FB |
| P1-M1-F19 | Public profile page | `/u/[username]` shows only fields the owner has made public; private → 404 | Must | FR2.6, SEC-7 | FB |
| P1-M1-F20 | Leaderboard participation preference | Students/Developers toggle opt-in; Recruiter requests rejected server-side and by DB constraint (no leaderboard in Phase 1) | Must | FR2.7, ER-24 | FB |
| P1-M1-F21 | Profile authorization | A user can read/write only their own private profile (RLS + API checks) | Must | SEC-2 | FB |
| P1-M1-F22 | Account-status enforcement | `account_status = disabled` blocks sign-in and API access (admin tooling is M13) | Should | FE-5 | FB |
| P1-M1-F23 | Auth abuse protection | Rate limiting / lockout on sign-in, sign-up, reset; password policy (≥ 10 chars, letter + digit) | Should | SEC-4 (supporting) | FB |
| P1-M1-F24 | Security event log | `auth_events` (sign-in ok/fail, reset requested, GitHub connected/disconnected) without secrets | Should | SEC-3 (supporting) | FB |
| P1-M1-F25 | Auth & profile screens | Login, Register, Reset, Onboarding, Profile/Settings generated through Stitch (mockups M1, M2) | Must | UI-2/3/5, M1/M2 mockups | FB |
| P1-M1-F26 | Avatar | Use GitHub avatar when connected; initials fallback; no uploads | Could | FR2.2 (supporting) | ST |

## 4. Module 2

*GitHub Integration and Repository Management* — FR4.x.

| ID | Name | Description | Pri | SRS | Set |
|---|---|---|---|---|---|
| P1-M2-F01 | GitHub connect flow | Server-side OAuth authorization-code flow with `state` (+PKCE); default scopes `read:user` (public data only) | Must | FE-1, FR2.3, LI-3, SI-2 | FB |
| P1-M2-F02 | Encrypted token storage | Token encrypted (AES-256-GCM, key version), stored server-side only; never sent to browser or logged | Must | SEC-3, CI-4 | FB |
| P1-M2-F03 | Disconnect GitHub | Revoke grant at GitHub, delete token, mark connection disconnected; completed analyses retained | Must | FR2.4 | FB |
| P1-M2-F04 | Connection health & revoked access | Validate token on use; 401/403 → status `revoked`, prompt reconnect, running jobs fail with retriable-after-reconnect | Must | LI-2, CI-5 | FB |
| P1-M2-F05 | Private-repository authorization step | Separate explicit consent screen ("Enable private repositories", explains `repo` scope) → re-authorize with elevated scope; revocable | Must | CON-10, LI-2, LI-3 | FB |
| P1-M2-F06 | List accessible repositories | Paginated, searchable list of repos the user can access (owner/collaborator/org member) | Must | FR4.2, FE-3 | FB |
| P1-M2-F07 | Submit repository URL | Parse `https://github.com/{owner}/{repo}` (+ `.git`, trailing paths, `/tree/branch`), normalize, descriptive validation errors | Must | FR4.1, USE-3 | FB |
| P1-M2-F08 | Repository access check | Confirm repo accessible with user's authorization; inaccessible and non-existent repos give the same message | Must | FR4.1 BR, SEC-6, ER-03 | FB |
| P1-M2-F09 | Repository metadata retrieval | Name, owner, visibility, default branch, description, primary language, size, archived/fork flags | Must | FE-2, FR4.4, ER-03, PER-2 | FB |
| P1-M2-F10 | Branch listing | Paginated branches with head SHA; default branch preselected | Must | FE-2 | FB |
| P1-M2-F11 | Commit listing | Paginated/searchable commits per branch (sha, message first line, author, date) | Must | FE-2 | FB |
| P1-M2-F12 | Next.js + TypeScript validation | Rules RL-VAL-01..09 at the selected commit | Must | FR4.3, ER-04, ER-05, SEC-6 | FB |
| P1-M2-F13 | Rejection with recorded reason | Unsupported/inaccessible → no job; reason code + user message stored on the repository record | Must | ER-05, FR4.9 | FB |
| P1-M2-F14 | Supported source retrieval | Download archive at pinned SHA, extract only supported + config files with safety checks, delete after job | Must | FR4.4, ER-03, ER-06, FE-2 | FB |
| P1-M2-F15 | Commit pinning | Resolve branch → commit SHA at request time; job and snapshot bind to that SHA | Must | FR5.9 BR, FR6.2 BR | FB |
| P1-M2-F16 | Create analysis job | Only after validation succeeds; stores repo, SHA, options; status `pending` | Must | FR4.5, ER-06 | FB |
| P1-M2-F17 | Job lifecycle & stages | `pending → processing → completed/failed` with stage + progress; status shown on UI | Must | FR4.7, UI-6, ER-22 | FB |
| P1-M2-F18 | Failure recording & retriable state | Failure code, safe message, internal diagnostic (no tokens/source), `is_retriable` | Must | ER-22, REL-3, REL-6 | FB |
| P1-M2-F19 | Imported repositories list | The user's imported (non-archived) repositories with latest job status | Must | FR4.6 | FB |
| P1-M2-F20 | Analysis history per repository | All jobs/snapshots for a repository, newest first | Must | FE-4, FR4.6 | FB |
| P1-M2-F21 | Reanalysis | New job → new snapshot; prior completed results untouched even if the new one fails | Must | FR4.8, ER-23, REL-2 | FB |
| P1-M2-F22 | Manage repositories | Archive/restore from list; explicit "Delete all data for this repository" with confirmation | Must | FE-4 | FB |
| P1-M2-F23 | Two-commit selection | Choose two commits of one repository; creates `commit_comparisons` row and triggers analyses where no completed snapshot exists | Must | FE-5, CON-13, LI-10 | ST |
| P1-M2-F24 | GitHub rate-limit handling | Read `x-ratelimit-*`/`retry-after`, conditional requests (ETag), backoff, retriable failure state, user-visible notice | Must | LI-4, CON-9, CI-8, REL-6 | FB |
| P1-M2-F25 | Safe error mapping | Central mapper turns GitHub/internal errors into user-safe messages with codes | Must | FR4.9, SEC-3 | FB |
| P1-M2-F26 | Quotas & concurrency | Max 2 active jobs/user, max 20 analyses/user/day (configurable) | Should | LI-4, LI-11 | FB |
| P1-M2-F27 | Worker queue robustness | Atomic claim (`SKIP LOCKED`), heartbeat, stale-job recovery, idempotent restart | Must | REL-1, REL-5 | FB |
| P1-M2-F28 | Repository size limits | Reject/fail with `REPO_TOO_LARGE` beyond limits (RL-SRC-04) | Must | LI-11, CON-18 | FB |
| P1-M2-F29 | Duplicate active-job prevention | One active job per (repo, SHA); second request returns existing job | Should | ER-23 | FB |
| P1-M2-F30 | Live status updates | Supabase Realtime (fallback polling 3 s) for job status | Should | UI-12, FR4.7 | FB |
| P1-M2-F31 | Repository management screens | Connect, import (URL + selector), repository list, branch/commit pickers, status, reanalyze, errors — via Stitch (mockup M4) | Must | FR4.x, UI-2/3/6 | FB |

## 5. Module 3

*Source Code Parsing and Static Analysis* — FR5.x. Owns Step 1 (file discovery) of the Module 4 methodology.

| ID | Name | Description | Pri | SRS | Set |
|---|---|---|---|---|---|
| P1-M3-F01 | Source file discovery | Include `.ts .tsx .js .jsx .mjs`; exclude `node_modules .next dist build coverage .git out .turbo .vercel` | Must | FE-1, FR5.1 | FB |
| P1-M3-F02 | Generated/minified/declaration exclusion | Skip `*.d.ts`, minified, generated-code files (RL-DISC-03) | Must | FE-1 | FB |
| P1-M3-F03 | Test & config flagging | Keep tests with `is_test`; flag `is_config`; detect matching test file per source | Must | FE-1, M4 Step 1 | FB |
| P1-M3-F04 | tsconfig resolution | Read `tsconfig*.json` incl. `extends`, `baseUrl`, `paths`, `references`; resolve aliases like `@/components/*` | Must | FE-1, M4 Step 1 | FB |
| P1-M3-F05 | Monorepo support | Multiple tsconfigs/workspaces; per-package alias resolution; `workspace_package` attribute | Must | M4 Step 1 | FB |
| P1-M3-F06 | Both routers | Detect `app/`, `pages/`, `src/app`, `src/pages`, simultaneously | Must | M4 Step 1 | FB |
| P1-M3-F07 | Too-small flag | < 15 source files ⇒ `too_small_for_reliable_assessment` on snapshot | Must | M4 Step 1 | FB |
| P1-M3-F08 | Tree-sitter AST parsing | Parse each file to AST (TypeScript/TSX grammars) | Must | FE-2, FR5.1, CON-5 | FB |
| P1-M3-F09 | Parse-failure isolation | Failed file skipped, logged (path, reason), job continues; counted in snapshot | Must | ER-22, REL-1 | FB |
| P1-M3-F10 | ts-morph semantic project | In-memory TS project from extracted files; symbol resolution; no type-check diagnostics, no execution | Must | FE-3, CON-5 | FB |
| P1-M3-F11 | Components, functions, hooks | Extract with names, ranges, export status, params, kind | Must | FE-3 | FB |
| P1-M3-F12 | Classes, interfaces, types, enums | Extract incl. members, `extends`/`implements` targets (names + resolved file) | Must | FE-3 | FB |
| P1-M3-F13 | Imports/exports | Static, `require`, literal `import()`, re-exports, namespace/default/named, type-only | Must | FE-3 | FB |
| P1-M3-F14 | Resolved import edges | Internal vs external; alias-resolved target file; evidence file+line; type-only (syntax + inferred) | Must | FE-3, FR5.6 | FB |
| P1-M3-F15 | Database-schema extraction | Parse Prisma schema, Drizzle schema, SQL migrations, TypeORM entities, Sequelize models, Mongoose schemas into entities/fields/relations | Must | FE-3 (database-schema), LI-7 | ST |
| P1-M3-F16 | LOC metrics | Physical, source, comment, blank lines per file and function | Must | FE-4, FR5.2 | FB |
| P1-M3-F17 | Cyclomatic complexity | Per function; file avg/max/sum | Must | FE-4 | FB |
| P1-M3-F18 | Cognitive complexity | Per function; file avg/max | Must | FE-4 | FB |
| P1-M3-F19 | Halstead metrics | n1, n2, N1, N2, vocabulary, length, volume, difficulty, effort | Must | FE-4 | FB |
| P1-M3-F20 | Maintainability index | Function and file level (Visual Studio formula) with colour band | Must | FE-4 | FB |
| P1-M3-F21 | Structure metrics | Max nesting depth, params, statements per function, nested callbacks, longest function | Must | FE-5, FR5.2 | FB |
| P1-M3-F22 | Comment density | Comment lines / physical lines per file | Should | FR5.2 | FB |
| P1-M3-F23 | TypeScript hygiene | Count `any`, `@ts-ignore`, `@ts-expect-error`, non-null `!`; `strict` flag from tsconfig | Must | FR5.5, brief table | FB |
| P1-M3-F24 | React/Next facts | `"use client"`/`"use server"` directive, hooks used, props count | Must | FR5.2 | FB |
| P1-M3-F25 | Duplication | Duplicated-line share per file and repository (token-based clone detection) | Should | FR5.5, brief table | ST |
| P1-M3-F26 | Code-smell rules engine | Config-driven rules with severity, threshold source and evidence | Must | FE-5, FR5.5 | FB |
| P1-M3-F27 | Unused imports | Imported bindings never referenced | Must | FE-5 | FB |
| P1-M3-F28 | Excessive dependencies | Fan-out / import-count thresholds | Must | FE-5 | FB |
| P1-M3-F29 | Circular dependencies (file level) | SCCs over runtime import edges; cycle list with path and evidence | Must | FE-5, FR5.6 | FB |
| P1-M3-F30 | Coupling metrics | Fan-in, fan-out, instability, CBO | Must | FE-6 | FB |
| P1-M3-F31 | Cohesion metrics | LCOM4 for classes; folder cohesion ratio (documented proxy) | Must | FE-6 | ST |
| P1-M3-F32 | Dependency depth | Depth from nearest entry point; longest chain | Must | FE-6 | FB |
| P1-M3-F33 | Class & module design metrics | WMC, abstractness, distance from main sequence (folder level) | Could | brief table | ST |
| P1-M3-F34 | Technical-debt ratio (estimated) | SQALE-style estimate with documented effort table, A–E rating | Could | brief table | ST |
| P1-M3-F35 | Repository-level summary | Totals, averages, distribution, hotspots, threshold compliance panel | Must | FR5.3 | FB |
| P1-M3-F36 | File-level metrics view | Table + detail drawer per file (selected snapshot only) | Must | FR5.4, USE-4 | FB |
| P1-M3-F37 | Search / filter / sort | By file, metric, finding category, severity, layer, test on/off | Must | FR5.7 | FB |
| P1-M3-F38 | Source evidence viewer | Finding → file + line range; snippet fetched live from GitHub for authorized owner, not stored | Must | FR5.8, SEC-1 | FB |
| P1-M3-F39 | Result persistence | Atomic store of file/repo results bound to repository + commit SHA + extractor version | Must | FR5.9, ER-07 | FB |
| P1-M3-F40 | Versioned analysis config | Editable YAML thresholds/mappings, hashed and stored per snapshot | Must | FR5.2 BR | FB |
| P1-M3-F41 | Static-analysis screens | Summary, file table, findings, cycles via Stitch (mockup M5) | Must | M5 mockup, UI-7 | FB |
| P1-M3-F42 | Stage timing instrumentation | Per-stage durations stored on job for PER-3/PER-4 evidence | Should | PER-3, PER-4 | FB |

## 6. Module 4

*Code Relationship Extraction and Graph Construction* — FR6.1–6.3, 6.6, 6.7. Step references are to the Module 4 methodology.

| ID | Name | Description | Pri | SRS | Set |
|---|---|---|---|---|---|
| P1-M4-F01 | File-level nodes | One node per file; path (repo-relative id), folder, LOC, function/export/import counts | Must | FR6.1, Step 2 | FB |
| P1-M4-F02 | Node flags | `is_test`, `is_config`, `is_barrel`, `is_entry_point` | Must | Step 2 | FB |
| P1-M4-F03 | Directive attribute | `use client` / `use server` / none | Must | Step 2 | FB |
| P1-M4-F04 | Next.js role classification | page, layout, route handler, server action, middleware, component, hook, service, util, type definition, config, test, other | Must | Step 2 | FB |
| P1-M4-F05 | Entry-point protection | page/layout/route/middleware/loading/error/not-found/server-action files never dead | Must | Step 2 | FB |
| P1-M4-F06 | External-package nodes | Optional node per npm package | Should | Step 2 | ST |
| P1-M4-F07 | Database-model nodes | Optional node per Prisma/Drizzle model | Should | Step 2 | ST |
| P1-M4-F08 | Runtime import edges | static import, `require`, literal `import()` handled per type rules | Must | FE-1, Step 3 #1 | FB |
| P1-M4-F09 | Type-only edges | Syntactic and inferred type-only imports; excluded from runtime cycles | Must | Step 3 #2 | FB |
| P1-M4-F10 | Dynamic import edges | `import()`, `next/dynamic`, `React.lazy` with literal paths; non-literal → unresolved | Must | Step 3 #3 | FB |
| P1-M4-F11 | Re-exports through barrels | Edge points to the real defining file, `via_barrel = true` | Must | Step 3 #4 | FB |
| P1-M4-F12 | Cross-file function calls | Call edges resolved by symbol | Must | FE-1, Step 3 #5 | ST |
| P1-M4-F13 | Component render edges | JSX usage of components defined in another file | Must | FE-1, Step 3 #6 | FB |
| P1-M4-F14 | Hook usage edges | Calls to custom hooks defined in another file | Must | Step 3 #7 | FB |
| P1-M4-F15 | Inheritance edges | `extends` / `implements` across files | Must | FE-1, Step 3 #8 | ST |
| P1-M4-F16 | API-call edges | `fetch`/`axios` to `/api/...` matched to `route.ts`; unmatched → unresolved | Must | Step 3 #9 | ST |
| P1-M4-F17 | Server-action call edges | Client/server file calling a `"use server"` function | Must | Step 3 #10 | ST |
| P1-M4-F18 | Context usage edges | Context definition ↔ providers/consumers | Must | Step 3 #11 | ST |
| P1-M4-F19 | Database-access edges | Files using Prisma/Drizzle/Supabase/Mongoose/Knex/raw SQL, linked to model when identifiable | Must | FE-1 (database-relationship), Step 3 #12 | FB |
| P1-M4-F20 | External-package usage edges | File → package usage with weight | Must | Step 3 #13 | FB |
| P1-M4-F21 | Route-structure edges | Layout wraps page/nested segments (`route_wraps`) | Must | Step 3 #14 | FB |
| P1-M4-F22 | Folder containment | Folder tree kept separate from dependency edges | Must | Step 3 #15 | FB |
| P1-M4-F23 | Edge attributes | type, weight, is_type_only, is_dynamic, via_barrel, crosses_folder/feature/server_client, evidence | Must | Step 3 | FB |
| P1-M4-F24 | Duplicate-edge merge | Merge by key summing `weight`; keep up to 20 deterministic evidence entries | Must | Step 3, Rules | FB |
| P1-M4-F25 | Unresolved list | Ambiguous/dynamic/unmatched references stored separately with reason and evidence | Must | Core principle 2 | FB |
| P1-M4-F26 | dependency-cruiser cross-check | Compare import edges; log mismatches by category | Must | Step 3 | FB |
| P1-M4-F27 | Layer assignment | One of presentation/state/logic/data/api/shared/unknown with `layer_confidence`, `layer_reason` | Must | Step 4 | FB |
| P1-M4-F28 | Editable mapping config | Layer mapping rules in YAML, not code | Must | Step 4 | FB |
| P1-M4-F29 | Layer-violation detection | 7 violation types with severity and reason | Must | Step 5 | FB |
| P1-M4-F30 | Editable violation matrix | Allowed/forbidden matrix + severities in YAML | Must | Step 5 | FB |
| P1-M4-F31 | Violation counts & weighted score | Per file and repository | Must | Step 5 | FB |
| P1-M4-F32 | Node feature computation | All NF-01…NF-89 features | Must | FR6.1/FE-3, Step 6 | FB |
| P1-M4-F33 | Per-repo normalization | Percentile (default) and z-score; raw values retained | Must | Step 6 | FB |
| P1-M4-F34 | Cycle detection | SCCs > 1 node over runtime edges; count, largest, files | Must | FE-4, Step 7 | FB |
| P1-M4-F35 | Coupled/central modules | Top by fan-in+fan-out, betweenness, PageRank | Must | FE-4, Step 7 | FB |
| P1-M4-F36 | God modules | High fan-in AND fan-out AND LOC | Must | Step 7 | FB |
| P1-M4-F37 | Dead files | Fan-in 0, not entry point, not test | Must | Step 7 | FB |
| P1-M4-F38 | Chain / density / components | Longest dependency chain, density, disconnected components | Must | Step 7 | FB |
| P1-M4-F39 | Modularity vs folders | Louvain communities compared with folder partition | Must | Step 7 | ST |
| P1-M4-F40 | Repo ratios | Cross-folder, cross-feature, weighted violation, unknown-layer, client-file ratios, files > 300 LOC | Must | Step 7 | FB |
| P1-M4-F41 | Barrel-file cycles | Cycles passing through barrel files | Must | Step 7 | FB |
| P1-M4-F42 | Findings list | Severity + evidence (files, edges, lines) with stable `rule_id` | Must | FE-4, Step 7 | FB |
| P1-M4-F43 | Repo-level feature vector | RV-01…RV-55 | Must | Step 7/8 | FB |
| P1-M4-F44 | Graph storage & versioning | Immutable completed snapshots bound to repo+commit; re-analysis creates new | Must | FR6.2, ER-09, FE-5 | FB |
| P1-M4-F45 | Graph integrity validation | Referential/attribute checks before marking complete | Must | ER-09 | FB |
| P1-M4-F46 | Failed-build handling | Failed with reason; never shown as completed; nothing partial visible | Must | Rules, ER-22 | FB |
| P1-M4-F47 | Determinism & graph hash | Canonical ordering, seeded algorithms, `graph_hash` | Must | Core principle 4 | FB |
| P1-M4-F48 | Visualization export | Cytoscape-ready JSON (nodes coloured by layer, violation/cycle flags) | Must | Step 8 #3 | FB |
| P1-M4-F49 | GNN-ready export | Node features, typed edge index, edge attributes, repo vector | Must | Step 8 #4, HO-01 | FB |
| P1-M4-F50 | Graph diff | Added/removed/changed nodes/edges; changed violations and metrics; compatibility check | Must | Step 8 #5 | ST |
| P1-M4-F51 | Interactive dependency graph viewer | `GraphCanvas` with zoom/pan, layer colours, violation + cycle highlight | Must | FR6.3, UI-8 | FB |
| P1-M4-F52 | Node inspector | File, layer, role, metrics, violations, in/out edges for selected node | Must | FR6.6 | FB |
| P1-M4-F53 | Edge inspector | Type, weight, flags, violation reason, evidence (file, line) | Must | FR6.7 | FB |
| P1-M4-F54 | Headless batch runner | CLI: repo URL/local dir → graph + exports without UI | Should | HO-11 | ST |
| P1-M4-F55 | Execution-zone attribute | `client` / `server` / `shared` / `unknown` per file (for `crosses_server_client`) | Must | Step 3 attr | FB |

## 7. Module 5

*Automatic Diagram Generation and Visualization* — FR6.4, 6.5, 6.8, 6.9, ER-10. **Coding gated by approval of DIAGRAM_SPECIFICATION §6.0.**

| ID | Name | Description | Pri | SRS | Set |
|---|---|---|---|---|---|
| P1-M5-F01 | DG-01 Folder structure | Folder tree with file counts; optional layer/risk colouring; always available | Must | FE-1, FR6.4 | FB |
| P1-M5-F02 | DG-02 Dependency | Files/folders as nodes, directed edges, thickness = weight, type-only hidden/dashed; always available | Must | FE-2 | FB |
| P1-M5-F03 | DG-03 Component/module | Boxes per module (feature folder or community), aggregated arrows with counts, public entry | Must | FE-2 | ST |
| P1-M5-F04 | DG-04 Component composition | Render + hook edges as tree from layouts/pages; server vs client marking | Must | FE-3 | FB |
| P1-M5-F05 | DG-05 Route/page structure | Route tree: layouts, dynamic segments, route groups, loading/error/not-found, API routes, middleware | Must | FE-3 | FB |
| P1-M5-F06 | DG-06 Class diagram | Classes/interfaces, extends/implements, key members; available with ≥ 3 related | Must | LI-7, FR6.4 | ST |
| P1-M5-F07 | DG-07 Call diagram | Scoped by start file/function + depth (default 2) | Must | FR6.4 | ST |
| P1-M5-F08 | DG-08 ER diagram | From schema entities only; fields, PK/FK, relations, cardinality | Must | FE-4 | ST |
| P1-M5-F09 | DG-09 Layered architecture | Bands, violation edges coloured by severity, collapse to folder | Must | FR6.4, FE-6 | FB |
| P1-M5-F10 | DG-10 Circular dependency | One panel per SCC, cycle path highlighted; "none found" result | Must | FE-6 | ST |
| P1-M5-F11 | DG-11 Server/client boundary | Two zones, crossing edges, client→server-only/DB highlight | Must | FR6.4 | ST |
| P1-M5-F12 | DG-12 API & data flow | UI → fetch → route/action → logic → model; unresolved shown as list | Must | FR6.4 | ST |
| P1-M5-F13 | Availability engine | Per-type rules; `unavailable` with specific reason; never empty/fake diagram | Must | FR6.4 BR, LI-7, CON-11 | FB |
| P1-M5-F14 | Diagram definition & generator | Deterministic generation into the `diagram` JSON contract | Must | FR6.4, ER-10 | FB |
| P1-M5-F15 | Persistence, cache, invalidation | Store definitions; cache by (snapshot, options hash, generator version); never overwrite | Must | Module 5 "What to store" | FB |
| P1-M5-F16 | Type selector & detail levels | Select only supported types; folder/module/file detail without rebuilding graph | Must | FR6.5 | FB |
| P1-M5-F17 | Filters | Folder, layer, feature, edge type, severity, tests on/off, type-only on/off, external on/off | Must | FR6.8 | FB |
| P1-M5-F18 | Scaling & grouping | Summary default, 150-node cap, auto grouping, expand/collapse drill-down | Must | Module 5 scaling | FB |
| P1-M5-F19 | Visible truncation notes | "showing 150 of 412 files, grouped by folder" | Must | Module 5 scaling | FB |
| P1-M5-F20 | Highlighting rules | Cycles, violations, hubs, god files, dead files | Must | FE-6 | FB |
| P1-M5-F21 | Colour modes & sizing | Layer (default) / risk / role; size ∝ fan-in+fan-out; top-N badge | Must | FE-6 | FB |
| P1-M5-F22 | Legend | Colours, line styles, markers for every diagram | Must | Module 5 highlighting | FB |
| P1-M5-F23 | Zoom, pan, fit | Controls + keyboard | Must | FR6.8, UI-8 | FB |
| P1-M5-F24 | Node click inspector | Reuses M4-F52 | Must | FR6.8 | FB |
| P1-M5-F25 | Edge click inspector | Reuses M4-F53 | Must | FR6.8 | FB |
| P1-M5-F26 | Search & neighbourhood focus | Search by name/path; 1- or 2-hop focus | Must | FR6.8 | FB |
| P1-M5-F27 | Path highlight | Shortest path between two selected nodes if one exists | Should | Module 5 interaction | ST |
| P1-M5-F28 | Loading/empty/unavailable/failed states | Distinct, explained UI states | Must | Module 5 interaction, UI-12 | FB |
| P1-M5-F29 | SVG export | Primary export; legend + metadata | Must | FR6.9 | FB |
| P1-M5-F30 | PNG export | Same content as SVG | Must | FR6.9 | FB |
| P1-M5-F31 | Mermaid export | Text export for reports (where the type maps to Mermaid) | Must | FR6.9 | ST |
| P1-M5-F32 | DOT export | Graphviz text export | Must | FR6.9 | ST |
| P1-M5-F33 | Export integrity | Matches snapshot/filters/level; contains legend, repo, commit, date; secret/source scan; authorized only | Must | FR6.9 BR, SEC-3 | FB |
| P1-M5-F34 | Comparison overlay | Added green, removed red, modified orange, unchanged faded; new/resolved violations; new/broken cycles | Must | FE-5 | ST |
| P1-M5-F35 | Comparison summary panel | Counts of added/removed/changed files+edges; Δ violations, cycles, key metrics | Must | FE-5 | ST |
| P1-M5-F36 | Incompatible-snapshot detection | Different extractor version/config/missing data → explicit message, no diff | Must | Module 5 comparison | ST |
| P1-M5-F37 | Comparison pair selection UI | Pick two snapshots/commits (uses M2-F23) | Must | FE-5 | ST |
| P1-M5-F38 | Render-failure handling | `failed` status + reason; no partial diagram shown as complete | Must | Module 5 errors | FB |
| P1-M5-F39 | Evidence verification | Post-generation assertion: every node/edge traces to snapshot rows | Must | Module 5 principle 1 | FB |
| P1-M5-F40 | Deterministic layout | Graphviz engine with fixed ordering/seeds; positions stored in definition | Must | Module 5 principle 4 | FB |
| P1-M5-F41 | "Estimated" labelling | Banner/badge when evidence is heuristic (e.g. low layer confidence, API matching with basePath) | Must | Module 5 must-not, CON-11 | FB |

## 7a. Module 13

*Platform Administration* — FR13.x, ER-25..ER-28. Authoritative specification: [ADMIN_SPECIFICATION.md](ADMIN_SPECIFICATION.md); tracker: [modules/MODULE_13.md](modules/MODULE_13.md). Added to Phase 1 on 2026-12-11.

| ID | Name | Description | Pri | SRS | Set |
|---|---|---|---|---|---|
| P1-M13-F01 | Admin authority gate | `requireAdmin()` on every admin page/route + `admin_assert()` inside every RPC; non-admin pages 404, APIs 403; disabled admin = non-admin | Must | FR13.1 BR, SEC-1 | FB |
| P1-M13-F02 | Admin bootstrap & role provisioning | `scripts/grant-admin.mjs` (grant/revoke); refuses unverified/disabled/no-profile/last admin; no UI or API path | Must | SEC-2, SECR-08 | FB |
| P1-M13-F03 | Admin navigation & layout | Admin nav item only for admins, `/admin` layout with tabs, ADMIN ribbon, `noindex` | Must | UI-2/3 | FB |
| P1-M13-F04 | Admin overview dashboard | User KPIs, queue health, latest failures, last audit rows | Should | ER-25/27 | FB |
| P1-M13-F05 | Admin API hardening | Zod, pagination caps, safe error catalogue, no-store, same-origin, rate limits, request ids | Must | SEC-3 | FB |
| P1-M13-F06 | Registered-user list | Server-side pagination (25/100) and sort | Must | FE-1, FR13.1, ER-25 | FB |
| P1-M13-F07 | List columns | User, category, status badge, masked e-mail, GitHub status, joined, last sign-in, repo/job counters | Must | FE-1 | FB |
| P1-M13-F08 | Search, filters & sort | Username/display-name prefix, exact e-mail match (no echo), status, category, admin, verified, GitHub | Must | FE-1 | FB |
| P1-M13-F09 | User detail drawer | Operational metadata only: ids, status + since, counters, GitHub status, ≤ 20 auth events (no IP), ≤ 20 admin actions | Must | FE-1 | FB |
| P1-M13-F10 | E-mail masking + audited reveal | Masked by default; explicit reveal audited and rate-limited | Must | SEC-2, BO-10 | FB |
| P1-M13-F11 | User statistics strip | Totals by status/category, new 7 d / 30 d, admins | Should | FE-1 | FB |
| P1-M13-F12 | Current-status presentation | Active/Disabled badge + derived chips (Unverified, Onboarding incomplete, Admin) | Must | FE-1, FR13.1 | FB |
| P1-M13-F13 | Disable account | Reason code + text (10–500) + typed confirmation | Must | FE-2, FR13.2, ER-26 | FB |
| P1-M13-F14 | Enable account | Symmetric to disable, reason required | Must | FE-2, FR13.2 | FB |
| P1-M13-F15 | Action guardrails | No self-action, no admin targets, idempotent, row lock, mutation rate limit | Must | FR13.2 BR | FB |
| P1-M13-F16 | Atomic status RPC | Status change + pending-job cancel + audit row in one transaction | Must | FR13.2 BR | FB |
| P1-M13-F17 | Session containment | RLS + proxy immediate block; Auth ban/unban sync with retry; DB authoritative | Must | FR1.2 BR, SEC-4 | FB |
| P1-M13-F18 | Queue interaction | Pending jobs → `ACCOUNT_DISABLED`; `claim_next_job()` skips disabled owners; processing jobs finish hidden | Must | EC-31, REL-2 | FB |
| P1-M13-F19 | Immutable audit log | Append-only table, no client privileges, update/delete/truncate blocked | Must | FR13.2 BR, BO-10 | FB |
| P1-M13-F20 | Audit coverage | Every admin mutation and sensitive read recorded (actor, target, action, reason, before/after, request id, hashed IP, UA family); role changes via trigger | Must | FR13.2 BR | FB |
| P1-M13-F21 | Audit log viewer | Filters, pagination, expandable before/after | Must | FR13.2 BR | FB |
| P1-M13-F22 | Audit CSV export | ≤ 10 000 rows, injection-safe, audited | Could | BO-10 | ST |
| P1-M13-F23 | Tamper-evident hash chain | `row_hash` chain + *Verify chain* | Should | BO-10 | ST |
| P1-M13-F24 | Analysis-jobs monitor list | All users' jobs, paginated | Must | FE-3, FR13.3, ER-27 | FB |
| P1-M13-F25 | Job operational fields | Status badge, stage/progress, trigger, attempt, queue wait, duration, worker (short), heartbeat age, failure code | Must | FR13.3 BR, UI-6 | FB |
| P1-M13-F26 | Job filters & sort | Status, stage, trigger, failure code, user, repo, date range, stale/stuck | Must | FE-3 | FB |
| P1-M13-F27 | Queue-health summary & banner | Counts, oldest pending, failure rate, p50/p90, healthy/degraded/down | Must | FE-3, UI-6 | FB |
| P1-M13-F28 | Near-real-time refresh | 5 s visibility-aware polling, pause, back-off | Should | UI-12 | FB |
| P1-M13-F29 | Stale/stuck detection | Aligned with 120 s reaper and 15 min job timeout | Must | REL-5, EC-28 | FB |
| P1-M13-F30 | Private-repository masking | `private · <repo-id8>` in all admin views | Must | FR13.3 BR, SEC-3 | FB |
| P1-M13-F31 | Failed-job inventory | Failed jobs with code, safe message, stage, retriable, attempt | Must | FE-4, FR13.4, ER-28 | FB |
| P1-M13-F32 | Job detail view | Timeline (all levels), stage timings, retry lineage, sanitized diagnostic card | Must | FE-4, ER-28 | FB |
| P1-M13-F33 | Worker diagnostic writer | `job_diagnostic/1` allow-list + 7-step redaction, `error`/`warn` events, transactional with job failure | Must | FR13.4 BR, REL-3, SEC-3, ER-22 | FB |
| P1-M13-F34 | Read-time payload guard | Second-pass redaction + source-like-block detector, fail closed, audited | Must | FR13.4 BR, SEC-3 | FB |
| P1-M13-F35 | Hard data exclusions | Tokens, ciphertext, source/evidence, analysis results, secret-scan previews, profile free text, IP data never returned | Must | FR13.3/13.4 BR, SEC-1/3 | FB |
| P1-M13-F36 | Failure analytics | Top codes, by stage, retriable ratio, 7-day trend | Should | FE-4 | ST |
| P1-M13-F37 | Copy-safe support summary | Job id, code, stage, timestamps only | Could | FE-4 | ST |
| P1-M13-F38 | Admin UI screens | `SCR-10..15` via Stitch + theme tokens; loading/empty/error; a11y; responsive | Must | UI-2/3/5/6/9/12, USE-5/6 | FB |
| P1-M13-F39 | Access-denied logging | `auth_events.admin_access_denied` | Should | SEC-1, BO-10 | ST |
| P1-M13-F40 | Step-up confirmation | Re-sign-in within 15 min before disabling | Could | SEC-4 | ST |

## 8. Build sets

| Wave | Content |
|---|---|
| **Wave 1 (FB)** | SH-F01..F11; M1 all except F26; M2 all except F23; M3 all except F15, F25, F31, F33, F34; M4 FB items (nodes, runtime/type/dynamic/barrel/render/hook/db/external/route/containment edges, layers, violations, features, analysis, storage, viewer); M5 diagrams DG-01, DG-02, DG-04, DG-05, DG-09 plus F13–F26, F28–F30, F33, F38–F41; M13 all except F22, F23, F36, F37, F39, F40 |
| **Wave 2 (ST)** | M1-F26; M2-F23; M3-F15/F25/F31/F33/F34; M4-F06/F07/F12/F15/F16/F17/F18/F39/F50/F54; M5 DG-03/06/07/08/10/11/12, F27, F31, F32, F34–F37; M13 F22, F23, F36, F37, F39, F40 |

Feature counts: SH 11 · M1 26 · M2 31 · M3 42 · M4 55 · M5 41 · M13 40 = **246 features** (206 before Module 13 joined Phase 1).

## 9. SRS traceability matrix

| SRS requirement | Feature IDs |
|---|---|
| FR1.1 | M1-F01, F02 |
| FR1.2 | M1-F04, F09, F10 |
| FR1.3 / ER-01 | M1-F05 |
| FR1.4 / ER-02 | M1-F06 |
| FR1.5 | M1-F07 |
| FR1.6 | M1-F08 |
| FR1.7 | M1-F03, F11 |
| FR2.1 | M1-F13, F15, F16 |
| FR2.2 | M1-F14, F26 |
| FR2.3 / FR2.4 | M1-F11, F16; M2-F01, F03, F05 |
| FR2.5 | M1-F17 |
| FR2.6 | M1-F18, F19 |
| FR2.7 / ER-24 | M1-F20 |
| FR4.1 | M2-F07, F08 |
| FR4.2 | M2-F06 |
| FR4.3 / ER-04 / ER-05 | M2-F12, F13 |
| FR4.4 / ER-03 | M2-F09, F14 |
| FR4.5 / ER-06 | M2-F16, F14; M3-F01 |
| FR4.6 | M2-F19, F20; SH-F03 |
| FR4.7 | M2-F17, F30 |
| FR4.8 / ER-23 | M2-F21, F29 |
| FR4.9 / ER-22 | M2-F13, F18, F25 |
| FR5.1 | M3-F01, F08 |
| FR5.2 | M3-F16..F24, F30 |
| FR5.3 | M3-F35 |
| FR5.4 | M3-F36 |
| FR5.5 | M3-F23, F25..F28 |
| FR5.6 | M3-F14, F29 |
| FR5.7 | M3-F37 |
| FR5.8 | M3-F38 |
| FR5.9 / ER-07 | M3-F39 |
| FR6.1 / ER-08 | M4-F01..F43 |
| FR6.2 / ER-09 | M4-F44..F47 |
| FR6.3 | M4-F51 |
| FR6.4 / ER-10 | M5-F01..F15 |
| FR6.5 | M5-F16 |
| FR6.6 | M4-F52 |
| FR6.7 | M4-F53 |
| FR6.8 | M5-F17, F23..F27 |
| FR6.9 | M5-F29..F33 |
| REL-1/2/3/5/6 | M2-F18, F21, F27, F24; M3-F09 |
| PER-2 / PER-3 / PER-4 | M2-F09; M3-F42; M4 (stage timer) |
| SEC-1 | M3-F38; all RLS (DATABASE_SCHEMA §6) |
| SEC-2 | M1-F21 |
| SEC-3 | M1-F24; M2-F02, F25; M5-F33 |
| SEC-4 | M1-F09, F23 |
| SEC-6 | M2-F08, F12 |
| SEC-7 | M1-F18, F19 |
| USE-1/3/4/5/6 | M2-F31; M2-F07; M3-F36; SH-F07 |
| UI-2…UI-12 | SH-F01..F11; M5-F22, F28 |
| CI-5 / CI-8 | M2-F04, F24 |
| SI-1…SI-5 | M2-F09/F14; M2-F01; DB; M3 service; M4 service |
| LI-2/3/4, CON-9/10 | M2-F01, F05, F24 |
| LI-7, CON-11 | M5-F13, F41 |
| FR13.1 / ER-25 / FE-1 | M13-F01, F06..F12 |
| FR13.2 / ER-26 / FE-2 | M13-F13..F23 |
| FR13.3 / ER-27 / FE-3 | M13-F24..F30 |
| FR13.4 / ER-28 / FE-4 | M13-F31..F37 |
| BO-10 | M13-F10, F19..F23, F39 |
| SEC-1/2/3/4 (admin extensions) | M13-F01, F02, F05, F17, F33..F35, F40 |

## 10. Requirements out of scope

FR3.1–FR3.7 (Module 12; SH-F01/F03/F04/F05 cover only navigation, repo list, detail container), FR7.1–FR7.9, FR8.x, FR9.x, FR10.x, FR11.x, FR12.x, ER-11…ER-21, ER-24 (leaderboard retrieval itself), PER-1/5/6/7 (PER-1 and PER-6 are measured on shell and snapshot retrieval as an adaptation), SEC-5, SEC-8, USE-2, USE-7, REL-4, SI-6…SI-9, BO-4…BO-10.
