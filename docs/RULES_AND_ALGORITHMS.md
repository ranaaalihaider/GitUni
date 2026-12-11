# 5. Rules and Algorithms

**Contents:** [5.1 Auth & session](#51-authentication-and-session-rules-rl-auth) · [5.2 Profile](#52-profile-rules-rl-prof) · [5.3 GitHub OAuth & tokens](#53-github-oauth-and-token-handling-rl-gh) · [5.4 Repository validation](#54-repository-validation-rl-val) · [5.5 Source retrieval](#55-source-retrieval-rl-src) · [5.6 File discovery](#56-file-discovery-rl-disc) · [5.7 AST parsing](#57-ast-parsing-and-extraction-rl-parse) · [5.8 Metrics](#58-metric-definitions-rl-met) · [5.9 Smells & thresholds](#59-code-smell-and-threshold-rules-rl-smell) · [5.10 Nodes](#510-node-creation-rl-node) · [5.11 Edges](#511-edge-extraction-rl-edge) · [5.12 Layers](#512-layer-assignment-rl-layer) · [5.13 Violations](#513-violation-detection-rl-viol) · [5.14 Features](#514-feature-computation-rl-feat) · [5.15 Graph analysis](#515-graph-analysis-rl-graph) · [5.16 Diagrams](#516-diagram-generation-rl-diag) · [5.17 Comparison](#517-comparison-mode-rl-cmp) · [5.18 Security rules](#518-cross-cutting-security-rules-rl-sec) · [5.19 Tie-breakers](#519-decision-rules-and-tie-breakers) · [5.20 Edge cases](#520-edge-cases)

Conventions: *(P)* = project-defined choice (reason stated); otherwise the source in parentheses. All numeric thresholds live in `packages/config/*.yaml` (editable, hashed into `analysis_configs`).

## 5.1 Authentication and session rules (RL-AUTH)

| ID | Rule |
|---|---|
| RL-AUTH-01 | Registration requires email, password, username, display name, category. Email is lower-cased and trimmed; uniqueness enforced by Supabase Auth. |
| RL-AUTH-02 | Password: ≥ 10 characters, ≥ 1 letter and ≥ 1 digit, ≤ 72 bytes; leaked-password check enabled if the Supabase plan supports it. Passwords are never logged or stored by GitUni code (Supabase hashes with bcrypt). |
| RL-AUTH-03 | Email verification required: a user with unconfirmed email can see only "verify your email" and cannot reach protected routes. |
| RL-AUTH-04 | Category is read from the registration form and validated server-side against the enum; any other value → 400. `user_metadata` is treated as untrusted; roles are never derived from it. |
| RL-AUTH-05 | GitHub sign-in: Supabase GitHub provider, scopes `read:user user:email`. A new GitHub user lands in onboarding until category and username are set. Supabase identity linking by email is allowed only when GitHub reports the email as verified. |
| RL-AUTH-06 | Failure responses are generic: "Invalid email or password" (no account enumeration); reset request always answers "If an account exists, a link was sent". OAuth denial → "GitHub authorization was cancelled or denied" (ER-02). |
| RL-AUTH-07 | Rate limits: sign-in 5 failures per email+IP per 15 min → 15-min cooldown message; sign-up and reset 5 per hour per IP (Supabase limits + app-level counter on `auth_events`). |
| RL-AUTH-08 | Every protected server request calls `supabase.auth.getUser()` (server-verified JWT). `getSession()` alone is never trusted for authorization. `proxy.ts` refreshes cookies and redirects; route handlers re-verify. |
| RL-AUTH-09 | Access token lifetime 1 h; refresh-token rotation on; reuse interval ≤ 10 s; inactivity timeout 7 days (Supabase settings). Expired/invalid/revoked → 401 and redirect to `/login?reason=expired` (SEC-4). |
| RL-AUTH-10 | Sign-out: default "this device" (`scope: local`); option "all devices" (`scope: global`). After sign-out the old JWT must fail `getUser()` within its remaining lifetime where Supabase revokes the session (test TC-M1-I-09). |
| RL-AUTH-11 | Password reset: link single-use, expiry ≤ 1 h; after `updateUser` all other sessions are revoked; confirmation email sent. |
| RL-AUTH-12 | Account status `disabled` ⇒ `current_user_active()` false ⇒ RLS denies all app data and the proxy redirects to a "Your account is disabled" page. |

## 5.2 Profile rules (RL-PROF)

| ID | Rule |
|---|---|
| RL-PROF-01 | Username unique case-insensitive, 3–30 chars `[a-z0-9_-]`, cannot start/end with `-`/`_`, reserved words (`admin`, `api`, `u`, `settings`, `login`, `register`, `support`, `gituni`, …) blocked. |
| RL-PROF-02 | Editable: display name, bio (≤ 500), headline, location, website (https only), skills (≤ 30, trimmed, deduplicated case-insensitively). Everything is stored as plain text and rendered escaped (no HTML/markdown). |
| RL-PROF-03 | Category is chosen once (RL-AUTH-04) and is immutable in Phase 1 (OQ-04); the UI shows it read-only. |
| RL-PROF-04 | University affiliation only for `student`. Choosing "Other" creates a `universities` row with `is_user_submitted=true`, `verified=false`. UI always labels it "Self-declared – not verified". |
| RL-PROF-05 | Visibility default `private`. Public page `/u/[username]` shows display name, category, bio, headline always when `public`; university/GitHub/skills only if their `share_*` toggle is on. Email, account status, connection details never appear publicly. Private profile URL returns 404 (not 403) to hide existence. |
| RL-PROF-06 | `leaderboard_opt_in` can be true only for `student`/`developer`; a request from a recruiter returns 403 `RECRUITER_NOT_ELIGIBLE` and the DB `CHECK` also blocks it (ER-24). No leaderboard exists in Phase 1. |
| RL-PROF-07 | A user may read/write only their own profile row (RLS `id = auth.uid()`); the server never accepts `user_id` from the request body. |

## 5.3 GitHub OAuth and token handling (RL-GH)

| ID | Rule |
|---|---|
| RL-GH-01 | **Connect flow:** `POST /api/github/connect/start` (authenticated) creates `state` (32 random bytes) and, where GitHub supports it, a PKCE verifier; both are stored in an httpOnly, `SameSite=Lax`, `Secure`, signed cookie bound to the user id, TTL 10 min; redirects to GitHub with scope `read:user` (default). |
| RL-GH-02 | **Callback:** reject if `error` param present (ER-02 path), state missing/mismatch/expired, or no session. Exchange `code` server-side with client secret. Call `GET /user` to read `id`, `login`, `avatar_url`. |
| RL-GH-03 | If `github_user_id` is already linked to another GitUni user → `GITHUB_ALREADY_LINKED`, token discarded. If the user signed in via the GitHub provider and the identity id differs → `GITHUB_IDENTITY_MISMATCH`. |
| RL-GH-04 | Token handling: AES-256-GCM with a random 12-byte IV, key from `GITHUB_TOKEN_ENC_KEY` (32 bytes), `key_version` stored for rotation. Stored in `access_token_enc`. Decryption only inside server code/worker, held in memory for the request/job, never logged, never put in URLs, errors, job events, exports or the browser. |
| RL-GH-05 | **Private-repo upgrade:** a separate screen explains that GitHub's OAuth `repo` scope is needed to read private repositories and that it also technically permits write access (GitUni only reads). On consent, re-authorize with `read:user repo`; verify via `X-OAuth-Scopes`; set `private_access_granted=true`. The user can revoke by disconnecting or from GitHub settings. |
| RL-GH-06 | **Disconnect:** call `DELETE /applications/{client_id}/grant` (basic auth with client credentials) to revoke; then delete the encrypted token, set `status='disconnected'`. Snapshots and repository records are retained (FR2.4). |
| RL-GH-07 | **Health:** any GitHub call returning 401 (or 403 `bad credentials`) marks the connection `revoked`, adds an `auth_events` row, and returns `GITHUB_AUTH_REVOKED`; the UI shows "Reconnect GitHub". Queued jobs for that user fail retriable. |
| RL-GH-08 | **Rate limits (LI-4, CON-9, CI-8):** read `x-ratelimit-remaining/reset` and `retry-after` on every response. Primary limit exhausted → no further calls; job fails `GITHUB_RATE_LIMITED` (retriable) with `retry_after`. Secondary limits (403/429 with `retry-after`) → wait ≤ 60 s inline, max 2 times, then fail retriable. Responses cached 60 s in memory; conditional requests (`If-None-Match`) used for repo list/branches/commits. Pagination `per_page=100`, hard cap 1 000 repos and 300 commits per listing. Network timeout 15 s metadata / 120 s archive; 3 retries with jitter for 5xx. |
| RL-GH-09 | All GitHub requests use HTTPS and header `Authorization: Bearer <token>` only for `api.github.com`; redirects to `codeload.github.com` are followed **without** forwarding the Authorization header (CI-2, SEC-3). |
| RL-GH-10 | Users who have not connected GitHub cannot import (A-03); the import UI routes them to the connect step. |

## 5.4 Repository validation (RL-VAL)

Executed at the **selected commit SHA** using at most: 1 metadata call, 1 recursive git-tree call (fallback to archive scan if truncated), ≤ 10 `package.json`/`tsconfig` content reads.

| ID | Step | Outcome on failure (code → user message) |
|---|---|---|
| RL-VAL-01 | URL parse (`^https://github\.com/([A-Za-z0-9-]{1,39})/([A-Za-z0-9._-]{1,100})(\.git)?(/.*)?$`), strip `.git`/path/query; reject other hosts, `javascript:`, non-https | `INVALID_URL` "Enter a GitHub repository URL like https://github.com/owner/name" (USE-3) |
| RL-VAL-02 | Access: `GET /repos/{o}/{r}` with the user's token; 404/403 → same response for missing and inaccessible; private repo requires `private_access_granted` | `REPO_NOT_FOUND_OR_INACCESSIBLE` "Repository not found or you do not have access. For private repositories, enable private access." |
| RL-VAL-03 | Not empty (tree has ≥ 1 blob) | `REPO_EMPTY` |
| RL-VAL-04 | Size/limits (RL-SRC-04) from metadata `size` and tree count | `REPO_TOO_LARGE` with the limits |
| RL-VAL-05 | Find qualifying packages: root `package.json` plus workspace package.json files (`workspaces`, `pnpm-workspace.yaml`, `packages/*`, `apps/*`; max 50). A package qualifies if `next` ∈ dependencies/devDependencies/peerDependencies | `NOT_NEXTJS` "No Next.js dependency found (LI-1)" |
| RL-VAL-06 | TypeScript evidence in the qualifying package (or ancestor): `tsconfig*.json` **or** `typescript` dependency, **and** ≥ 1 `.ts/.tsx` (non-`.d.ts`) file | `NOT_TYPESCRIPT` |
| RL-VAL-07 | TypeScript dominance: `.ts/.tsx` files ≥ 50 % of all candidate source files within qualifying packages *(P: SRS says "primarily")* | `TS_NOT_PRIMARY` |
| RL-VAL-08 | Router sanity: `app/`, `src/app/`, `pages/` or `src/pages/` exists in a qualifying package. Missing ⇒ **accept with warning** `NO_ROUTER_DETECTED` (route diagram will be unavailable) | warning only |
| RL-VAL-09 | Record result: `validation_status` accepted/rejected, `validation_code/message`, `validation_details` (packages, next version, ts flags, counts). Rejected ⇒ **no job created** (ER-05); accepted ⇒ eligible for FR4.5 (ER-04). Validation is re-run at job creation and again by the worker after retrieval (defence in depth, SEC-6). |

## 5.5 Source retrieval (RL-SRC)

| ID | Rule |
|---|---|
| RL-SRC-01 | Resolve branch → SHA via `GET /repos/{o}/{r}/commits/{branch}`; user-selected commits are verified to belong to the repo. The SHA is immutable for the job (FR5.9 BR). |
| RL-SRC-02 | Download `GET /repos/{o}/{r}/tarball/{sha}` (one API call regardless of file count; follows redirect per RL-GH-09), streaming; abort if bytes exceed the cap. |
| RL-SRC-03 | Extract to `${TMP}/gituni/{job_id}/` only entries that are regular files with extension in the supported set **or** whitelisted config files (`package.json`, `tsconfig*.json`, `jsconfig.json`, `next.config.*`, `pnpm-workspace.yaml`, `schema.prisma`, `drizzle.config.*`, `*.sql` under `migrations|drizzle|supabase`, `*.entity.ts`). Path-traversal (`..`, absolute paths), symlinks and hardlinks are skipped; max single file 1 MB (larger source files skipped + logged). |
| RL-SRC-04 | **Limits** *(P, configurable)*: archive ≤ 150 MB; extracted ≤ 100 MB; ≤ 20 000 repo entries; **≤ 3 000 analyzable source files** (beyond ⇒ `REPO_TOO_LARGE`). PER-3/4 targets apply to ≤ 500 files. |
| RL-SRC-05 | Nothing is executed: no `npm install`, no scripts, no `eval`, no `next build`, no loading of config files as code (e.g. `next.config.js` is parsed as AST only). |
| RL-SRC-06 | Temp directory is deleted in a `finally` block and by a startup/hourly sweeper for directories older than 2 h. Source never leaves the worker. |

## 5.6 File discovery (RL-DISC)

| ID | Rule |
|---|---|
| RL-DISC-01 | Include extensions `.ts .tsx .js .jsx .mjs` (spec). `.mts .cts .cjs` are listed in config but **disabled** by default (OQ-15). |
| RL-DISC-02 | Exclude directories (any depth): `node_modules`, `.next`, `dist`, `build`, `coverage`, `.git`, `out`, `.turbo`, `.vercel`, `.cache`. |
| RL-DISC-03 | Exclude: `*.d.ts`; minified (`*.min.js`, or any line > 1 000 chars, or mean line length > 200 over ≥ 5 lines); generated code: header within the first 10 lines matching `@generated|auto-generated|generated by|DO NOT EDIT`, or path matches `**/__generated__/**`, `**/generated/**`, `**/*.generated.*`, `**/prisma/generated/**`, `**/.contentlayer/**`. Excluded files are counted (`skipped_file_count`) with reason. |
| RL-DISC-04 | Tests are **kept** and flagged `is_test` if: name `*.test.*`/`*.spec.*`, or inside `__tests__`, `tests`, `test`, `e2e`, `cypress`, `playwright`. |
| RL-DISC-05 | Config files flagged `is_config`: `*.config.{js,mjs,ts,cjs}`, `next.config.*`, `tailwind.config.*`, `postcss.config.*`, `eslint.config.*`, `jest.config.*`, `vitest.config.*`, `playwright.config.*`, `drizzle.config.*`, `.eslintrc.js`, `babel.config.*`. |
| RL-DISC-06 | **tsconfig resolution:** for each source file, the owning tsconfig is the nearest ancestor `tsconfig.json` (or the one referenced by `references`). Resolve `extends` (relative paths and `node_modules`-less package refs → warn and ignore) merging `compilerOptions.baseUrl`/`paths` with child-overrides-parent semantics; `paths` patterns with one `*` supported; multiple targets tried in order; first existing file (try `.ts .tsx .d.ts .js .jsx .mjs`, `/index.*`) wins. `jsconfig.json` is used if no tsconfig. Implemented through ts-morph/TS `ts.resolveModuleName` with a virtual host over extracted files. |
| RL-DISC-07 | An import resolving to a **repo file** is *internal*; to a workspace package of the same repo (via `workspaces` name) is *internal* resolved to its entry; everything else (non-relative, not alias, not workspace) is *external* with package name normalization (`@scope/name`, `name`; `node:` and builtins → `builtin`). |
| RL-DISC-08 | Monorepo: every qualifying package and tsconfig is processed in one run; `workspace_package` set on each file; edges across packages are allowed. |
| RL-DISC-09 | Routers: detect `app/` and `pages/` (root or `src/`) per package, both may coexist. Pages-router `pages/_app`, `_document`, `_error`, `404`, `500` are entry points. |
| RL-DISC-10 | Fewer than 15 analyzable source files (excluding tests/configs) ⇒ `too_small = true`; analysis still completes; every score/diagram shows the banner "too small for reliable assessment". |
| RL-DISC-11 | Output order is always sorted by path (byte-wise, NFC) so downstream results are deterministic. |

## 5.7 AST parsing and extraction (RL-PARSE)

| ID | Rule |
|---|---|
| RL-PARSE-01 | Each file is parsed by Tree-sitter (`typescript` grammar for `.ts/.mts`, `tsx` for `.tsx/.jsx/.js/.mjs` where JSX is possible). A tree containing `ERROR`/`MISSING` nodes covering > 20 % of bytes marks the file `parse_failed`. |
| RL-PARSE-02 | `parse_failed` or a thrown exception ⇒ file skipped, row in `analysis_job_events` (`warn`, code `PARSE_FAILED`, path, reason), counted in `parse_failure_count`; build continues. If > 30 % of files fail ⇒ job fails `TOO_MANY_PARSE_FAILURES`. Files with small, recoverable errors (< 20 %) are analyzed and flagged `partial`. |
| RL-PARSE-03 | Division of labour *(TD-03)*: **Tree-sitter** produces function boundaries, tokens, comments and per-function metrics (CC, cognitive, Halstead, nesting, statements, params); **ts-morph** (TypeScript compiler API, no diagnostics, no type-check run) produces module resolution, exports/imports, symbol binding for JSX/hooks/calls/classes. Functions are joined by (path, start line, start column); a mismatch is logged `FUNCTION_BOUNDARY_MISMATCH` and the Tree-sitter record wins for metrics. |
| RL-PARSE-04 | **Dependencies are not installed.** Type information for external packages is therefore unavailable (`any`). External relationships (DB clients, `next/*`, `react`) are detected by *import binding provenance* (identifier ← import from package X ← variable initialised by `new X()` / `X()` ← re-exported by a local module), not by external type resolution. In-repo symbol resolution uses the TS binder/checker normally. |
| RL-PARSE-05 | Extracted items: file; imports/exports (default, named, namespace, type-only, `export * from`, `export { x } from`); functions (declaration, expression, arrow, method, accessor, hook = name `use[A-Z]`); components (function/class returning JSX or `React.memo/forwardRef` wrapper, PascalCase); classes (members: name, kind, visibility, static); interfaces; type aliases; enums; directives (`"use client"`/`"use server"` as first statement, or inline `"use server"` as first statement of a function). |
| RL-PARSE-06 | Props count: for a component, number of destructured/declared parameters of its first parameter's type literal/interface (resolved in-repo); unknown ⇒ number of destructured keys; else 0 (flag `props_unknown`). |
| RL-PARSE-07 | Database schema extraction (ST wave): Prisma (`schema.prisma` parsed by a small grammar-based parser: models, fields, `@id`, `@relation`, enums, `@@id`), Drizzle (`pgTable/mysqlTable/sqliteTable` calls, `references(() => t.col)`), SQL migrations (`CREATE TABLE`, `ALTER TABLE ADD CONSTRAINT FOREIGN KEY`, via `node-sql-parser`; unparsable statements logged), TypeORM (`@Entity`, `@Column`, `@PrimaryGeneratedColumn`, `@OneToMany` etc.), Sequelize (`sequelize.define`, `Model.init`, `hasMany/belongsTo`), Mongoose (`new Schema({...})`, `ref`). Unparsable files are skipped with a warning; partial entities are marked `incomplete`. |

## 5.8 Metric definitions (RL-MET)

| ID | Metric | Definition / formula | Source |
|---|---|---|---|
| RL-MET-01 | LOC | `loc` = physical lines; `blank` = whitespace-only; `comment` = lines containing only comment text; `sloc = loc − blank − comment`; lines with code plus trailing comment count as code | ESLint `max-lines` counting; cross-checked with `cloc` |
| RL-MET-02 | Cyclomatic complexity (per function) | `CC = 1 +` count of: `if` (incl. `else if`), `for`, `for…in`, `for…of`, `while`, `do…while`, `case` with a test (not `default`), `catch`, conditional `?:`, logical `&&`, `||`, `??`, logical assignment `&&= \|\|= ??=`, and (to match the pinned ESLint ≥ 9) optional chaining `?.` and default values in parameters/destructuring. Nested functions are scored separately and not added to the parent. File: `cc_sum`, `cc_avg`, `cc_max`; top-level module code scored as pseudo-function `<module>` only if it has branches. `branch_points = CC − 1` | McCabe (1976); NIST SP 500-235; ESLint `complexity`. The pinned ESLint version and goldens decide edge cases (TD-10) |
| RL-MET-03 | Cognitive complexity | Per SonarSource whitepaper v1.7: +1 for each `if/else if/else`, ternary, `switch`, `for/while/do`, `catch`, labelled `break/continue`, each *sequence* of like binary logical operators (+1 per change of operator), each recursion call; **nesting increment** (+ current nesting level) for `if`, ternary, `switch`, loops, `catch`; nesting level +1 inside nested functions/lambdas (no structural increment for the function itself); `else`/`else if` get no nesting increment | G. A. Campbell, *Cognitive Complexity* (SonarSource, 2018); validated against `eslint-plugin-sonarjs` `cognitive-complexity` |
| RL-MET-04 | Structure | `max_nesting_depth` (blocks of `if/for/while/do/switch/try/catch/with` and callbacks); `max_params`; `max_statements` (statements directly in function body incl. nested blocks, as ESLint `max-statements`); `longest_function_loc` (physical lines of function including signature); `max_nested_callbacks` (function expressions passed as call arguments, nested) | ESLint `max-depth`, `max-params`, `max-statements`, `max-lines-per-function`, `max-nested-callbacks` |
| RL-MET-05 | Halstead | Over **runtime tokens only** *(P: type annotations, interfaces, type aliases, comments excluded since they are erased)*. Operators: keywords, punctuators/operators (excluding `;` and `,`), bracket pairs `()`, `[]`, `{}` counted once per pair, JSX fragment pair; Operands: identifiers, literals, template text chunks, JSX element/attribute names. `n1,n2` distinct; `N1,N2` totals; `n = n1+n2`; `N = N1+N2`; `V = N·log2(n)`; `D = (n1/2)·(N2/n2)`; `E = D·V` (0 if n2 = 0 or n = 0). Per function and per file | Halstead (1977); operator/operand convention documented because none is standardised |
| RL-MET-06 | Maintainability Index | Per function: `MI = max(0, (171 − 5.2·ln(HV) − 0.23·CC − 16.2·ln(SLOC)) · 100 / 171)` (HV, CC, SLOC of the function; SLOC ≥ 1; HV ≥ 1). File MI = SLOC-weighted mean of function MI; files without functions use file HV, CC = 1, SLOC. Bands: 20–100 green, 10–19 yellow, 0–9 red | Oman & Hagemeister (1992) as normalised in Microsoft Visual Studio (no comment term) |
| RL-MET-07 | Comment density | `comment_ratio = comment_lines / loc`; reference band 20–30 % for context only; **no finding** is raised for low/high density *(P)* | NASA SATC (Rosenberg) |
| RL-MET-08 | Fan-in / fan-out | `fan_in(f)` = distinct internal files with ≥ 1 dependency edge to `f` (any edge type except containment, external, db, and `factual_barrel_hop`); `fan_out(f)` symmetric; `*_runtime` variants count only `imports_runtime`, `reexports`, `imports_dynamic` | Henry & Kafura (1981), applied at file level |
| RL-MET-09 | Instability | `I = fan_out / (fan_in + fan_out)`; 0 if both are 0 | R. C. Martin (2002) |
| RL-MET-10 | CBO | `|fan_in-neighbours ∪ fan_out-neighbours|` | Chidamber & Kemerer (1994), file level |
| RL-MET-11 | Cohesion | (a) **LCOM4** per class = number of connected components in the graph whose nodes are methods and whose edges connect methods that access a common `this.field` or call each other (1 = cohesive; ≥ 2 = split candidate); constructors excluded. Reported; no threshold. (b) **Folder cohesion** = `internal_edges / (internal_edges + edges leaving folder)` over distinct file-level dependency edges of files directly in the folder; null if < 2 files. React function modules have no LCOM; folder cohesion is the only cohesion measure for them. Labelled "proxy" in the UI | Hitz & Montazeri (1995); (b) is a documented proxy (OQ-09) |
| RL-MET-12 | Dependency depth | `depth_from_entry(f)` = length of the shortest path from the nearest entry-point file over dependency edges (excluding containment and type-only). Unreachable ⇒ `null`, `reachable_from_entry=false`. `longest_dependency_chain` = longest path (edge count) in the SCC-condensed DAG of runtime edges; ties resolved by lexicographically smallest path; path stored | Graph theory (condensation DAG) |
| RL-MET-13 | WMC | `WMC(class) = Σ CC(method)` | Chidamber & Kemerer (1994); bands per NASA SATC (1–20 good, 20–100 moderate, > 100 investigate) |
| RL-MET-14 | Abstractness & distance | Per folder module: `A = (#interfaces + #type aliases + #abstract classes) / (#interfaces + #type aliases + #abstract classes + #concrete classes)`; `I` at folder level from folder-crossing edges; `D = |A + I − 1|` | Martin (2002) |
| RL-MET-15 | Duplication | Token-based clone detection (jscpd, `minTokens = 100`, `minLines = 10`, tests included, generated excluded) *(aligned with SonarQube's "100 tokens / 10 lines" definition)*. `duplication_ratio(file)` = lines belonging to ≥ 1 clone / `loc`; repo = Σ duplicated lines / Σ `loc` | SonarQube duplication definition |
| RL-MET-16 | TypeScript hygiene | counts of `any` type nodes (explicit annotations/assertions, `as any`, `<any>`, generic args), `// @ts-ignore`, `// @ts-expect-error`, postfix non-null `!` (not `!=`); `ts_strict` from `compilerOptions.strict` (or all strict-family flags) | TSConfig reference; typescript-eslint `no-explicit-any`, `ban-ts-comment`, `no-non-null-assertion` |
| RL-MET-17 | Technical-debt ratio (estimated) | `TDR = Σ remediation_minutes(findings) / (30 × Σ sloc of non-test files) × 100`. Remediation minutes per finding *(P, SQALE-style table)*: low 5, medium 15, high 30, critical 60, info 0. Rating: A ≤ 5 %, B 6–10 %, C 11–20 %, D 21–50 %, E > 50 %. Always shown as **"estimated"** | SonarQube metric definitions (ratings, 30 min/LOC development cost); effort table is ours |
| RL-MET-18 | Not measurable statically | Test coverage (SonarQube ≥ 80 % gate), Core Web Vitals (LCP/INP/CLS), ISO/IEC 25010 sub-characteristics (no numeric method), runtime behaviour — **never reported for analyzed repos**; replaced by `has_matching_test` presence. The same coverage and Web Vitals numbers are used as quality gates for GitUni itself (TD-09) | CON-8, LI-5 |

## 5.9 Code smell and threshold rules (RL-SMELL)

Rule engine: `findings` row per violation of a threshold; `rule_id` stable; `evidence.metric = {name, value, threshold, source}`. **Info** findings are stored but hidden by default in the UI (filter).

| Rule ID | Scope | Condition → severity | Source of threshold |
|---|---|---|---|
| SM-CC | function | CC > 10 → info; > 15 → low; > 20 → medium; > 25 → high | McCabe/NIST (10; ≤ 15 mature projects); ESLint default 20; Microsoft CA1502 (25) |
| SM-COG | function | cognitive > 15 → medium; > 30 → high *(P: 2×)* | SonarSource S3776 / sonarjs (15) |
| SM-FILE-LOC | file | `loc` > 300 → medium; > 600 → high *(P: 2×)* | ESLint `max-lines` (300) |
| SM-FN-LOC | function | > 15 → info; > 50 → medium; > 100 → high *(P: 2×)* | SIG (≤ 15); ESLint `max-lines-per-function` (50) |
| SM-NEST | function | depth > 4 → medium; > 6 → high *(P)* | ESLint `max-depth` (4) |
| SM-PARAMS | function | > 3 → info; > 4 → low; > 7 → medium *(P)* | ESLint `max-params` (3); SIG (≤ 4) |
| SM-STMT | function | > 10 → info; > 20 → low *(P: 2×)* | ESLint `max-statements` (10) |
| SM-CB-NEST | function | nested callbacks > 10 → medium | ESLint `max-nested-callbacks` (10) |
| SM-BRANCH | function | branch points > 4 → info | SIG *Building Maintainable Software* |
| SM-MI | file | MI 10–19 → low; 0–9 → medium | Visual Studio bands |
| SM-DUP-FILE | file | duplication > 10 % → low; > 30 % → medium *(P)* | derived from Sonar 3 % repo gate |
| SM-DUP-REPO | repo | duplication > 3 % → medium | SonarQube "Sonar way" (≤ 3 %) — applied to the whole snapshot, not only new code |
| SM-UNUSED-IMPORT | file | any import binding never referenced (excluding side-effect imports, `React` for classic JSX runtime) → low | typescript-eslint `no-unused-vars` semantics |
| SM-FANOUT | file | internal fan-out > 15 → low; > 25 → medium *(P)* | CBO literature range 1–25 (no universal value) |
| SM-CYCLE | repo/SCC | runtime SCC of size ≥ 2 → medium; size ≥ 5 → high *(P)* | Acyclic Dependencies Principle (Martin) |
| SM-TS-ANY | file | `any` count ≥ 1 → low; ≥ 10 → medium *(P)* | typescript-eslint `no-explicit-any` (target 0) |
| SM-TS-IGNORE | file | any `@ts-ignore` → medium; `@ts-expect-error` → low | typescript-eslint `ban-ts-comment` |
| SM-TS-NONNULL | file | `!` count ≥ 1 → info; ≥ 5 → low *(P)* | typescript-eslint `no-non-null-assertion` |
| SM-TS-STRICT | repo | `strict` not enabled → medium | TSConfig `strict` |
| SM-WMC | class | WMC > 20 → info; > 100 → medium | NASA SATC |
| SM-DEBT | repo | rating C → medium; D/E → high | SonarQube debt ratio ratings |
| SM-NO-TEST | repo | share of source files without matching test > 80 % → info | proxy for coverage (RL-MET-18) |

Architectural findings (Module 4) are listed in §5.15.

## 5.10 Node creation (RL-NODE)

| ID | Rule |
|---|---|
| RL-NODE-01 | One node per analyzable file; `id` = repo-relative POSIX path (NFC). Skipped/failed files get **no node** but appear in `skipped` lists. Optional external-package nodes (`pkg:<name>`) and DB-model nodes (`db:<orm>:<Model>`) are added only if the corresponding edges exist. |
| RL-NODE-02 | `is_barrel`: file base name `index` **and** (re-export statements ≥ 50 % of top-level statements, ≥ 1 re-export). |
| RL-NODE-03 | `directive`: first-statement string-literal directive prologue `"use client"` or `"use server"` (before imports; comments allowed). Both present ⇒ `use client` wins and a finding `AR-DIRECTIVE-CONFLICT` (low) is raised. |
| RL-NODE-04 | **Next.js role (first match wins):** (1) `is_test` ⇒ `test`; (2) `is_config` ⇒ `config`; (3) app router: `page.*` ⇒ page; `layout.*`/`template.*` ⇒ layout; `route.*` ⇒ route_handler; `loading/error/global-error/not-found/default.*` ⇒ other-entry but role `component` for UI files; (4) pages router: `pages/api/**` ⇒ route_handler; other `pages/**` ⇒ page (`_app`, `_document` ⇒ layout); (5) `middleware.*`/`proxy.*` at root/src ⇒ middleware; (6) file-level `"use server"` or exports containing inline `"use server"` functions ⇒ server_action; (7) exports hook(s) and no component ⇒ hook; (8) exports component(s) ⇒ component; (9) only type/interface/enum exports ⇒ type_definition; (10) path/name matches services/domain/features/lib or `*.service.*|*.repository.*` ⇒ service; (11) path matches utils/helpers/constants or only pure functions ⇒ util; (12) else other. Patterns in `nextjs-roles.yaml`. |
| RL-NODE-05 | **Entry points:** app router `page, layout, template, loading, error, global-error, not-found, default, route, middleware/proxy`, metadata files (`sitemap, robots, manifest, icon, apple-icon, opengraph-image, twitter-image`), `instrumentation.*`; pages router every file under `pages/` plus `_app/_document/_error`; every server-action file; root-level `next.config.*` is config not entry. Entry points are never dead (RL-GRAPH-06). |
| RL-NODE-06 | **Execution zone:** `client` if directive `use client`; `server` if route handler, middleware, server action, or app-router file without `use client`; otherwise propagated over runtime/dynamic/reexport/render edges: a file reachable only from `client` files ⇒ `client`; only from `server` files ⇒ `server`; from both ⇒ `shared`; unreachable ⇒ `unknown`. Pages-router page components ⇒ `shared` (rendered on both). Propagation iterates in sorted order to a fixpoint (deterministic). |
| RL-NODE-07 | `exports_db_client`: the file exports (directly or through re-export) a binding whose provenance (RL-PARSE-04) is a DB client constructor/factory. |
| RL-NODE-08 | `server_only_markers[]`: the file itself imports `server-only`, `next/headers`, `fs`/`node:*` builtins (fs, child_process, net), a DB client, or has `exports_db_client` (used by DG-11 highlight; not a violation by itself). |

## 5.11 Edge extraction (RL-EDGE)

General: edge direction = source depends on target; **evidence-only**: an edge exists only when proven by the TS binder/checker on in-repo symbols or by literal syntax. Everything else → `graph_unresolved` (never an edge, never an "estimated edge"). Regex is not used to detect relationships (routes patterns are matched by a segment-based matcher, not regex over source).

| ID | Rule |
|---|---|
| RL-EDGE-01 | **Runtime import:** `import x from`, `import 'x'`, `require('literal')`, `export … from` (as import part of re-export handled by RL-EDGE-04). Resolved with RL-DISC-06/07; external ⇒ RL-EDGE-13. |
| RL-EDGE-02 | **Type-only:** `import type`, `export type … from`, or every specifier `type`-modified, **or inferred**: all imported symbols resolve to type-only declarations (interface, type alias) or are referenced only in type positions (checker). `meta.type_only_reason = syntax|inferred`. Mixed value+type imports ⇒ runtime edge. Type-only edges are excluded from runtime cycles. |
| RL-EDGE-03 | **Dynamic:** `import('literal')`, `next/dynamic(() => import('literal'))`, `React.lazy(() => import('literal'))` ⇒ `imports_dynamic`. Non-literal argument (variable, template with expression) ⇒ unresolved `dynamic_import_nonliteral` with expression text. |
| RL-EDGE-04 | **Re-export through barrels:** for `export { a } from './x'` / `export * from './x'` the barrel gets a `reexports` edge to the *defining* file after following chains (max depth 10; cycle ⇒ stop, record `AR-BARREL-CYCLE`), `via_barrel=true`. A file importing `a` **from a barrel** gets an **effective** `imports_runtime` edge to the *defining* file with `via_barrel=true` (this is the edge used for coupling, violations, features and diagrams). The **factual** hop consumer → barrel is also stored with `meta.factual_barrel_hop=true`; it is excluded from fan-in/out, violations and diagrams, but is used for (a) runtime cycle detection (the barrel really loads at runtime), (b) barrel dead-file tests, (c) the dependency-cruiser comparison. `import * as ns from barrel` or untraceable symbols keep a normal edge to the barrel. Evidence keeps the import line. |
| RL-EDGE-05 | **Call across files:** call expression whose callee symbol resolves to a function/method declared in another repo file (through imports, namespace imports, barrels, class instance methods typed in-repo). Unresolvable callee (dynamic dispatch, `any`) ⇒ `call_unresolved` (sampled: max 200 per snapshot, counts kept). Edge `meta.pairs` lists up to 20 `{caller_symbol, callee_symbol, line}` so DG-07 can draw function-level nodes. |
| RL-EDGE-06 | **Render:** JSX element/fragment tag identifier resolving to a component defined in another file (`<Foo/>`, `<ns.Foo/>`, `lazy` components resolved through RL-EDGE-03). Intrinsic elements (`div`) and external package components ⇒ none / `external_use`. |
| RL-EDGE-07 | **Hook usage:** call to an identifier `use[A-Z]…` resolving to an in-repo function. Built-in/external hooks ⇒ `external_use`. |
| RL-EDGE-08 | **Inheritance:** `class A extends B`, `implements I`, `interface J extends K` where target resolves to another repo file. |
| RL-EDGE-09 | **API call:** `fetch(url, init?)`, `axios(url)`, `axios.get/post/put/patch/delete(url)`, `ky/ofetch` equivalents where `url` is a string literal or template literal beginning with a literal `/api/`; template expressions become `*` segments. Matching: build route table from `app/**/route.*` and `pages/api/**` (route groups `(g)` removed, `@slot` ignored, `[id]` single segment, `[...s]` catch-all, `[[...s]]` optional catch-all) honouring `basePath` literal in `next.config.*` if present. Match when exactly one route fits (specificity: static > dynamic > catch-all). `meta.method` from `init.method` literal or axios verb, default GET; if the matched route exports that HTTP method ⇒ `meta.method_matched=true`, else the edge is still verified by URL but `method_matched=false` (shown as warning). No match / ambiguous / non-literal URL / external host ⇒ unresolved (`api_call_unmatched|ambiguous`). Presence of `rewrites()`/`redirects()` in `next.config.*` ⇒ matches get `is_estimated=true` and the diagram carries the "estimated" label. |
| RL-EDGE-10 | **Server action call:** an imported function (or inline action) defined in a file/function with `"use server"` and (a) called, or (b) passed as `action`/`formAction`/`onClick` prop or bound via `.bind`, from any file. `crosses_server_client` is true when the caller zone is `client`. |
| RL-EDGE-11 | **Context:** `createContext` call result bound to symbol *C* defines a context file. `useContext(C)` or `use(C)` in file *F* ⇒ `context_use {role: consumer}` F→defining file; `<C.Provider>`/`<C>` ⇒ `{role: provider}`. Custom hooks wrapping `useContext` are resolved through RL-EDGE-07. |
| RL-EDGE-12 | **Database access:** a file has `db_access` if it contains call/member/tagged-template expressions whose receiver traces (RL-PARSE-04) to: `@prisma/client`, `drizzle-orm*`, `@supabase/supabase-js` / `@supabase/ssr`, `mongoose`, `knex`, `pg`, `mysql2`, `postgres`, `@vercel/postgres`, `@neondatabase/serverless`, `better-sqlite3`, `@libsql/client`, `typeorm`, `sequelize`, or raw SQL (string/tagged template whose first token is `SELECT|INSERT|UPDATE|DELETE|WITH|CREATE|ALTER|DROP` passed to such a receiver). Model linking: Prisma `client.<delegate>.<op>` → model `<Delegate>` found in parsed schema (case-insensitive first-letter map); Drizzle `from(t)/insert(t)/update(t)/delete(t)` where `t` resolves to an in-repo `pgTable(...)` symbol; Supabase `.from('literal')` → table literal if present in schema entities; Mongoose `Model.find` where `Model` resolves to in-repo `mongoose.model(...)`. Model unidentifiable ⇒ edge to `db:client` pseudo-target kept as attribute `meta.model=null` on a `db_access` edge to the file's DB-client module (or to `pkg:<package>` when no local module). `meta.operation` ∈ read/write/unknown from method name (find/select/get ⇒ read; create/insert/update/delete/upsert ⇒ write). |
| RL-EDGE-13 | **External package usage:** every non-internal, non-builtin import ⇒ `external_use` to `pkg:<name>` (optional node), weight = number of import statements. `type-only` external imports have `is_type_only=true`. |
| RL-EDGE-14 | **Route structure:** from the app/pages tree: nearest ancestor `layout.*` → each `page.*`/nested `layout.*` in its segment subtree gets `route_wraps` (layout → child); `template`, `loading`, `error`, `not-found` wrap their segment's page similarly (attribute `meta.wrapper_kind`); root layout wraps all. Route groups and parallel/intercepting segments are preserved in `meta.segment_path`. |
| RL-EDGE-15 | **Folder containment** is built from paths into `graph_folders` (not `graph_edges`). |
| RL-EDGE-16 | **Attributes:** `crosses_folder` = source folder ≠ target folder; `crosses_feature` = features differ where feature = first path segment under a configured feature root (`features/`, `modules/`, `src/features/`, `app/(group)/<segment>` when no feature root exists) — files outside any feature are `null` (never crossing); `crosses_server_client` = zones are exactly `client` vs `server`. |
| RL-EDGE-17 | **Merge & evidence:** edges are merged by the key in DATABASE §7 and `weight` summed; evidence entries sorted by (file, line) and truncated to 20; `evidence.total` preserved in `meta.occurrences`. |
| RL-EDGE-18 | **dependency-cruiser cross-check:** run `depcruise` with the same tsconfig, `tsPreCompilationDeps: true` and Node-resolution only on extracted files; compare internal file→file import sets (type-only distinguished). Report `agreement = |A∩B| / |A∪B|`, and lists `only_ours` / `only_depcruise` with a reason category (`barrel_attribution`, `alias_unresolved`, `inferred_type_only`, `dynamic_literal`, `require_call`, `other`). Mismatches are logged to `graph_snapshots.depcruise_report` and warn-level job events; **they never alter the graph**. Barrel `via_barrel` edges are compared after expanding to barrel level. |
| RL-EDGE-19 | **Problem handling:** parse failure ⇒ file skipped (RL-PARSE-02); non-literal dynamic import ⇒ unresolved; duplicates merged; relationships proven only by heuristics (e.g., matching a function by name) are **never** edges. |

## 5.12 Layer assignment (RL-LAYER)

Config `layers.yaml` (editable) contains: content signal definitions, role→layer map, folder→layer map, confidence values, conflict policy.

| ID | Rule |
|---|---|
| RL-LAYER-01 | Signals are evaluated in priority order **Content → Next.js role → Folder name**. Each produces candidate layers with strength. |
| RL-LAYER-02 | **Content signals (strongest, base confidence 0.90):** (a) file returns JSX **and** has DB access ⇒ `presentation` with `layer_reason = "returns JSX; also accesses database (violation)"` *(interpretation, OQ-08: otherwise the HIGH/CRITICAL "presentation accesses DB" rules could never fire)*; (b) imports/calls a DB client, no JSX ⇒ `data`; (c) returns JSX, no DB access ⇒ `presentation`; (d) exports `use*` hooks, or creates context/store (`createContext`, zustand `create`, redux `createSlice/configureStore`, `atom`) ⇒ `state`; (e) route handler or `"use server"` file ⇒ `api`; middleware ⇒ `api`; (f) only type/interface/enum/const-literal exports, **or** no JSX/React/DB/network/`next/*` runtime use and zero runtime internal imports (leaf utility) ⇒ `shared`. |
| RL-LAYER-03 | **Role signals (0.70):** page/layout/component ⇒ `presentation`; hook ⇒ `state`; route_handler/server_action/middleware ⇒ `api`; service ⇒ `logic`; util/type_definition ⇒ `shared`; config/test ⇒ `unknown` (excluded from architecture ratios, RL-LAYER-07). |
| RL-LAYER-04 | **Folder signals (weakest, 0.50):** `components/`, `app/`, `pages/` ⇒ presentation; `hooks/`, `store/`, `stores/`, `context/`, `contexts/`, `providers/` ⇒ state; `services/`, `features/`, `domain/`, `lib/`, `usecases/` ⇒ logic; `repositories/`, `db/`, `prisma/`, `database/`, `drizzle/` ⇒ data; `types/`, `utils/`, `constants/`, `helpers/` ⇒ shared. Deepest matching folder segment wins; ties (same depth) ⇒ no folder candidate. |
| RL-LAYER-05 | **Resolution:** take the highest-priority level that produced candidates. If it produced **exactly one** layer ⇒ choose it. If **multiple different layers at the same level** ⇒ look at the next lower level: exactly one layer there that is among the conflicting set ⇒ choose it with confidence 0.60 and `layer_conflict=true`; else `unknown` (`reason = "conflicting signals at <level>"`). If no level produced candidates ⇒ `unknown` (`reason = "no signals"`). |
| RL-LAYER-06 | **Cross-level disagreement** (higher level wins but a lower level proposes a different layer): confidence = base − 0.20 (min 0.30), `layer_conflict_note` records the disagreeing signal. **Agreement** of a lower level: confidence = min(1.0, base + 0.05 per agreeing lower level). |
| RL-LAYER-07 | `test` and `config` files get `unknown` with `excluded_from_architecture=true`: they are excluded from `unknown_layer_ratio`, violation sources and layered diagrams (shown only if "tests on"). |
| RL-LAYER-08 | `layer_confidence`, `layer_reason` (text) always stored. Diagram nodes with confidence < 0.60 get an "estimated" marker (M5-F41). |
| RL-LAYER-09 | `unknown_layer_ratio = unknown / analyzable files` is reported as a repo feature and a finding `AR-UNKNOWN-LAYERS` (low ≥ 25 %, medium ≥ 50 %, high ≥ 75 % *(P)*): "a high ratio of unknown files is itself a sign of poor structure". |

## 5.13 Violation detection (RL-VIOL)

| ID | Rule |
|---|---|
| RL-VIOL-01 | Violations are computed on **dependency edges** after layer assignment, using `violations.yaml` (matrix in DATABASE §8). Every violating edge gets `is_violation`, `violation_type`, `severity`, and a readable reason (e.g. "presentation file `app/page.tsx` imports data-layer file `lib/db.ts` (HIGH: presentation must not access the database directly)"). |
| RL-VIOL-02 | Edges whose **source** is a test or config file, or whose endpoints have `unknown` layer, or edge types `route_wraps`, `external_use`, `context_use` to same-layer files, are not rated. |
| RL-VIOL-03 | Matrix lookup uses (source layer, target layer). `api_call`, `server_action_call` edges are mapped to the *target's* layer but rated as `A` when source ∈ {presentation, state}. |
| RL-VIOL-04 | Content rules: `CLIENT_DB_ACCESS` (critical), `CLIENT_BAAS_ACCESS` (high), `PRES_DB_DIRECT` (high) are raised on `db_access` edges and on imports of `exports_db_client` modules according to the source's directive/layer. |
| RL-VIOL-05 | Type-only and dynamic-type edges: severity reduced by one level (critical→high … low→low, never below low); `CLIENT_DB_ACCESS` is **not** raised for type-only edges. |
| RL-VIOL-06 | `DATA_TO_PRES`, `LOGIC_TO_PRES`, `SHARED_UP` per matrix; each edge counted once per merged edge (weight does not multiply count). |
| RL-VIOL-07 | **MIXED_HANDLER (medium, estimated):** an `api`-layer file where all three signals hold: (1) validation signal — imports `zod|yup|joi|valibot|class-validator|ajv` or calls `.parse/.safeParse/.validate` on such a binding; (2) DB signal — has `db_access` edges; (3) business-logic signal — handler cyclomatic complexity ≥ 10 **or** contains no edge to a `logic`-layer file. Marked `estimated=true` because the three signals are heuristics. |
| RL-VIOL-08 | **FEATURE_INTERNALS (medium):** `crosses_feature` is true and the target is not that feature's public index (`features/<f>/index.*` or a barrel `is_barrel` directly in the feature root) and the source is not inside the target feature. |
| RL-VIOL-09 | Score: per file `violation_count` and `violation_score` (Σ severity weights, DATABASE §8) over violations where the file is the source; repo: counts per severity, `weighted_violation_ratio`. |
| RL-VIOL-10 | Each violation also creates a `findings` row (`AR-VIOL-<TYPE>`) with the edge id, evidence, and reason. |

## 5.14 Feature computation (RL-FEAT)

| ID | Rule |
|---|---|
| RL-FEAT-01 | **Analyzable files** = nodes of kind `file` with `parse_status ∈ {ok, partial}`, excluding tests and configs unless stated. Counting denominators: ratios in RV-27..34 use analyzable files/edges; `files_over_300_loc_ratio` uses analyzable files. |
| RL-FEAT-02 | Features NF-01…NF-89 per DATABASE §10; each raw value stored; normalization P/Z/B per DATABASE §10. Missing values never imputed silently: they are stored `null` with the normalized value 0. |
| RL-FEAT-03 | `depth_from_entry` for unreachable files = `max_depth_in_repo + 1` in the normalized/GNN vector (raw stays `null`). |
| RL-FEAT-04 | Hubs: top `N = clamp(round(0.05·n), 3, 10)` analyzable files by `fan_in + fan_out`, ties by path. |
| RL-FEAT-05 | God module: `fan_in ≥ P90(fan_in)` **and** `fan_out ≥ P90(fan_out)` **and** `loc ≥ 300`, with absolute floors `fan_in ≥ 5` and `fan_out ≥ 8` so tiny repos do not flag everything *(P)*. |
| RL-FEAT-06 | Percentile P90 uses nearest-rank on sorted values (deterministic). |

## 5.15 Graph analysis (RL-GRAPH)

| ID | Rule |
|---|---|
| RL-GRAPH-01 | **Cycles:** build digraph over `imports_runtime` + `reexports` edges between internal files using the **factual** graph (includes `factual_barrel_hop` edges, because barrels load at runtime; effective via-barrel edges are skipped to avoid double counting) and **excluding** type-only, dynamic, containment, external. Tarjan SCC; components of size > 1 (or self-loop) are cycles. Report `cycle_count`, largest size, member files, a representative cycle path (shortest cycle through the lexicographically smallest member), edge ids. A secondary list `cycles_with_dynamic` is produced with dynamic edges included (configurable `include_dynamic_in_cycles=false`, OQ-14). Cycles are ordered by size desc then smallest path. |
| RL-GRAPH-02 | **Barrel cycles:** cycles (RL-GRAPH-01) in which at least one member `is_barrel`; finding `AR-BARREL-CYCLE`. |
| RL-GRAPH-03 | **Centrality:** over runtime+dynamic+reexport+render+hook edges (internal): PageRank (damping 0.85, tol 1e-8, max iter 100, weights = edge weight), betweenness (Brandes, unweighted, normalized; when n > 2 000 use k = 500 sampled pivots with seed 42). Tops: top-10 by `fan_in+fan_out`, by betweenness, by PageRank. |
| RL-GRAPH-04 | **God modules:** RL-FEAT-05 → finding `AR-GOD-MODULE` (high). |
| RL-GRAPH-05 | **Hubs / coupled:** hubs by RL-FEAT-04 → finding `AR-HUB` (info). |
| RL-GRAPH-06 | **Dead files:** `fan_in = 0` over **all** dependency edge types (including type-only), not an entry point, not a test, not config ⇒ `is_dead`; finding `AR-DEAD-FILE` (low) with the label "no static inbound dependency (may be used via non-literal imports, framework conventions, or external tooling)". |
| RL-GRAPH-07 | **Chain, density, components:** longest chain (RL-MET-12), density = E / (N(N−1)) over internal runtime edges, number of weakly connected components (isolated files counted). |
| RL-GRAPH-08 | **Modularity:** undirected weighted projection of internal dependency edges; Louvain (`networkx.community.louvain_communities`, `seed=42`, resolution 1, nodes sorted) → communities; `Q_community`; folder partition = first two path segments under the source root (config `module_depth`, default top-level feature folder) → `Q_folder`; `modularity_gap = Q_community − Q_folder`; finding `AR-LOW-MODULARITY` (medium) if `Q_folder < 0.2` and gap > 0.2 *(P)*. |
| RL-GRAPH-09 | **Ratios:** per RV-27..34 using RL-FEAT-01 denominators. |
| RL-GRAPH-10 | **Findings catalogue (Module 4):** `AR-CYCLE` (medium/high by size, same bands as SM-CYCLE), `AR-BARREL-CYCLE` (medium), `AR-GOD-MODULE` (high), `AR-HUB` (info), `AR-DEAD-FILE` (low), `AR-VIOL-*` (by violation severity), `AR-UNKNOWN-LAYERS` (RL-LAYER-09), `AR-LOW-MODULARITY`, `AR-CROSS-FEATURE-HEAVY` (cross-feature ratio > 0.30 ⇒ medium *(P)*), `AR-DEEP-CHAIN` (longest chain > 12 ⇒ low *(P)*), `AR-LARGE-FILE-RATIO` (> 20 % of files over 300 LOC ⇒ medium *(P)*), `AR-ALL-IN-ONE-FOLDER` (> 70 % of analyzable files in one folder ⇒ medium *(P)*), `AR-LOGIC-IN-UI` (presentation files with `cc_max > 15` or > 3 function calls into `data`-layer ⇒ low, estimated), `AR-TOO-SMALL`, `AR-DIRECTIVE-CONFLICT`, `AR-UNRESOLVED-HIGH` (unresolved ratio > 0.25 ⇒ info). Each finding carries evidence (files, edge ids, lines). The module **never** claims AI-written code; wording is "quality symptoms". |
| RL-GRAPH-11 | **Determinism:** nodes and edges sorted by id; algorithms seeded (42); floating values rounded to 6 decimals before hashing; `graph_hash = sha256(canonical JSON of nodes, edges, unresolved, cycles, repo_vector)` with sorted keys and no timestamps. |
| RL-GRAPH-12 | **Integrity validation (before persist):** every edge endpoint exists; no duplicate merge keys; weights ≥ 1; every violation edge has severity and reason; layer ∈ enum; enum values valid; counts in `repo_vector` equal recomputed counts; features have no NaN/inf. Failure ⇒ job `failed` with `GRAPH_INVALID`. |
| RL-GRAPH-13 | **Graph diff (RL-CMP also):** see §5.17. |
| RL-GRAPH-14 | **Outputs:** visualization JSON (Cytoscape elements: node data incl. layer colour key, `in_cycle`, violation flags; edge data incl. type, weight, violation) and GNN export per DATABASE §10. |

## 5.16 Diagram generation (RL-DIAG)

Per-diagram rules are in [DIAGRAM_SPECIFICATION.md](DIAGRAM_SPECIFICATION.md). Global rules:

| ID | Rule |
|---|---|
| RL-DIAG-01 | Diagrams read stored snapshot rows only; they never write to graph tables and never create nodes/edges that do not exist (M5-F39 verifies). |
| RL-DIAG-02 | Input ordering: all lists sorted by `id`; layout engine receives sorted input and a fixed seed; identical (snapshot, options, generator version) ⇒ identical `definition_hash`. |
| RL-DIAG-03 | Availability decided *before* layout; unavailable/needs_input diagrams return a reason code, never an empty drawing. A valid result with nothing to show (e.g. no cycles) has `status=available`, `result=none_found` and an explanatory message. |
| RL-DIAG-04 | Scaling: default detail level = folder (module for DG-03); node cap 150; above the cap nodes are grouped by folder (or community if `group_by=community`) and shown as expandable groups with a visible note. |
| RL-DIAG-05 | Rendering failure ⇒ `status=failed` with reason; no partial diagram is returned or cached. |
| RL-DIAG-06 | Uncertain evidence ⇒ `estimated=true` + reasons (e.g. layer confidence < 0.60, `MIXED_HANDLER`, rewrite-affected API matches) shown as a badge and legend entry. |

## 5.17 Comparison mode (RL-CMP)

| ID | Rule |
|---|---|
| RL-CMP-01 | Compatible snapshots: same `repository_id`, same graph `schema_version`, same `extractor_version`, same `config_hash`, both `completed`. Otherwise `compatible=false` with reason (`EXTRACTOR_VERSION_DIFFERS`, `CONFIG_DIFFERS`, `SCHEMA_VERSION_DIFFERS`, `MISSING_DATA`); **no diff is computed or drawn**; the UI offers "re-analyze the older commit with the current version" (creates a new snapshot). |
| RL-CMP-02 | Node identity = path. *added* (only in head), *removed* (only in base), *modified* (in both and `content_hash` differs, **or** layer/role/violation_count/in_cycle changed), *unchanged* otherwise. Renames appear as removed + added (rename detection is not attempted in Phase 1). |
| RL-CMP-03 | Edge identity = merge key. *added*, *removed*, *modified* (`weight`, `severity`, `is_violation` or `evidence` line set changed), *unchanged*. |
| RL-CMP-04 | Violations: *new* (edge violating in head, not in base), *resolved* (violating in base, not in head or no longer violating), *changed severity*. Cycles: compare SCC member sets — *new* cycle (no base SCC shares ≥ 1 node), *broken* (base SCC with no head SCC sharing ≥ 1 node, or size decreased to 1), *changed*. |
| RL-CMP-05 | Summary: counts added/removed/changed files and edges; Δ violation count and weighted score; Δ cycle count and largest cycle; Δ for avg_cc, avg_mi, duplication ratio, fan metrics max, files over 300 LOC, unknown-layer ratio, god-module count. |
| RL-CMP-06 | Colours: added green, removed red, modified orange, unchanged neutral/faded (opacity 0.35). Overlay applies to DG-01, 02, 03, 09, 10 (and DG-08 when schema entities differ). |
| RL-CMP-07 | Diff results are stored in `graph_diffs` (immutable) and reused. |

## 5.18 Cross-cutting security rules (RL-SEC)

| ID | Rule |
|---|---|
| RL-SEC-01 | Logging: loggers use a redaction layer masking `ghp_`, `gho_`, `ghu_`, `ghs_`, `github_pat_`, `sb_secret_`, `sb_publishable_` (keys never logged anyway), JWT-shaped strings (`eyJ…`), `Authorization` headers, cookies, and any env value listed in `SECRET_ENV_NAMES`. |
| RL-SEC-02 | `failure_diagnostic`, `analysis_job_events`, API errors and exports are built from allow-listed fields (code, stage, counts, relative path, line); stack traces are stored only after redaction and are not client-readable. Source text, tokens and absolute temp paths are never included. |
| RL-SEC-03 | Source evidence snippets are fetched live per request using the owner's token, limited to ≤ 80 lines around a finding, never cached server-side, never part of exports. |
| RL-SEC-04 | Exports are scanned for secret patterns (RL-SEC-01 list) and for blocks of source-like text; any hit fails the export closed (HTTP 500 `EXPORT_BLOCKED`, event logged without content). |
| RL-SEC-05 | Every API validates inputs with Zod/Pydantic; ids are UUIDs; paths are normalized and must belong to the snapshot's file list. |

## 5.19 Decision rules and tie-breakers

| ID | Situation | Decision | Reason |
|---|---|---|---|
| DR-01 | Two layer signals at the same level disagree | Fall to next level if exactly one agrees, else `unknown` | Spec: conflicts ⇒ unknown |
| DR-02 | Higher-priority level disagrees with lower | Higher wins, confidence −0.20 | Spec priority order |
| DR-03 | File has JSX + DB access | `presentation` + violation | Makes the HIGH/CRITICAL rules reachable |
| DR-04 | Import via barrel | Edge to defining file, `via_barrel=true` | Spec |
| DR-05 | Import is type-only by inference | `imports_type` | Matches TS emit; avoids false cycles |
| DR-06 | Dynamic import in cycles | Excluded by default | Lazy loading doesn't create init-order cycles; reported separately |
| DR-07 | API call matches route but method differs | Edge verified by URL, `method_matched=false` | URL is literal evidence; method flagged |
| DR-08 | `rewrites()` present | API matches `is_estimated` | Rewrites can change targets |
| DR-09 | Sorting ties | Path ascending (byte-wise NFC) | Determinism |
| DR-10 | Percentile ties | Average rank | Fairness for equal values |
| DR-11 | Threshold on `info` | Stored, hidden by default | Reduce noise but keep traceable |
| DR-12 | Supabase browser client in `"use client"` file | `CLIENT_BAAS_ACCESS` high (configurable) | RLS cannot be verified statically |
| DR-13 | Test files | Nodes kept, flagged, excluded from dead/violation/ratios | Spec keeps tests but not as architecture |
| DR-14 | Repo < 15 files | Analyze, flag | Spec |
| DR-15 | Re-analysis same SHA | New snapshot, expect same `graph_hash` | Determinism check |

## 5.20 Edge cases

| ID | Case | Handling |
|---|---|---|
| EC-01 | Monorepo with several Next apps + shared packages | RL-DISC-08; one graph; `workspace_package`; edges across packages allowed; layers applied globally |
| EC-02 | `app/` and `pages/` both present | Both detected; both route trees shown; route conflicts noted |
| EC-03 | Barrel file re-exporting 200 modules | One `reexports` edge per target; consumers link to real targets; barrel's `fan_out` high but flagged `is_barrel` and excluded from `AR-GOD-MODULE`/`SM-FANOUT` |
| EC-04 | Barrel cycle (a→index→a) | `AR-BARREL-CYCLE`; counted in cycles |
| EC-05 | `import(variable)` | Unresolved `dynamic_import_nonliteral` |
| EC-06 | Path alias with multiple targets / missing target | Try in order; none exists ⇒ unresolved `alias_unresolved` + finding counted in unresolved ratio |
| EC-07 | `extends` pointing to a package (`@tsconfig/next`) not available | Warn `TSCONFIG_EXTENDS_EXTERNAL`; continue with local options |
| EC-08 | Tiny repo (< 15 files) | RL-DISC-10 banner; scores marked unreliable |
| EC-09 | Huge repo (> 3 000 files / > 150 MB) | Rejected at validation, `REPO_TOO_LARGE`; no partial analysis |
| EC-10 | Repo of 501–3 000 files | Analyzed; PER-3/4 targets not guaranteed; progress UI; warning shown |
| EC-11 | GitHub primary rate limit hit mid-job | Job fails `GITHUB_RATE_LIMITED` retriable with reset time; no partial snapshot |
| EC-12 | Secondary rate limit | RL-GH-08 backoff |
| EC-13 | Private repo, user has not enabled private access | `REPO_NOT_FOUND_OR_INACCESSIBLE` with hint to enable private access |
| EC-14 | Access revoked mid-job | 401 ⇒ connection `revoked`; job fails retriable after reconnect |
| EC-15 | Repository deleted/renamed after import | Validation at reanalysis ⇒ `REPO_NOT_FOUND_OR_INACCESSIBLE`; old snapshots retained; rename resolved by `github_repo_id` |
| EC-16 | Force-pushed branch (commit SHA vanished) | Fetch by SHA fails ⇒ `COMMIT_NOT_FOUND`; snapshots remain valid for their SHA |
| EC-17 | Empty repo / no source files | `REPO_EMPTY` / `NO_SOURCE_FILES` |
| EC-18 | Parse errors in some files | RL-PARSE-02 |
| EC-19 | JS-heavy repo with some TS | `TS_NOT_PRIMARY` if TS < 50 % |
| EC-20 | Two files with same path different case | Treated as distinct ids; warning on case-insensitive collision |
| EC-21 | Symlink or path traversal in archive | Skipped (RL-SRC-03) |
| EC-22 | Very long file (> 1 MB) or minified bundle committed | Skipped + logged |
| EC-23 | `"use client"` file importing server-only code | Violation per matrix/DB rules; `crosses_server_client` edge |
| EC-24 | Server action defined inline in a server component | Node role stays component; `has_server_actions`; edges created from callers/binds; layer `api` only for file-level `"use server"` |
| EC-25 | Context provider and consumer in different layers | `context_use` edges rated by matrix (usually state→state) |
| EC-26 | Dynamic route fetch like `/api/users/${id}` | Template-segment matching RL-EDGE-09 |
| EC-27 | Same SHA analyzed twice concurrently | Duplicate-job prevention returns existing job (M2-F29) |
| EC-28 | Worker killed mid-job | Stale heartbeat ⇒ `pending` again (attempt+1) or `WORKER_LOST`; temp dir swept; nothing persisted |
| EC-29 | Graph service down | `GRAPH_SERVICE_UNAVAILABLE` retriable |
| EC-30 | User disconnects GitHub while job pending | Job fails retriable `GITHUB_AUTH_REVOKED`; existing results unaffected |
| EC-31 | Disabled account with running jobs | Jobs finish but results hidden until re-enabled (RLS); M13 fails *pending* jobs as `ACCOUNT_DISABLED` and blocks claiming (see EC-33, RL-ADM-07) |
| EC-32 | Schema file present but unparsable | ER diagram `unavailable: schema files found but could not be parsed` |
| EC-33 | Admin disables a user who has a `processing` job | Job finishes and the snapshot is persisted but stays hidden (RLS) while disabled; **pending** jobs fail as `ACCOUNT_DISABLED` (retriable); enabling restores visibility (RL-ADM-07) |
| EC-34 | Two admins disable/enable the same user at the same time | Row lock serialises them; the second call returns `changed:false` and writes **no** audit row (RL-ADM-06) |
| EC-35 | Supabase Auth ban/unban API unavailable after a status change | DB status is authoritative and already enforced by RLS + `proxy.ts`; UI shows `authSync=failed` with *Retry sync* (audited) (RL-ADM-09) |
| EC-36 | Admin is disabled / loses the role while an admin page is open | Next request fails `is_admin()` → pages 404, API 403; polling UI shows "Administrator access revoked" and stops |
| EC-37 | Failed job predates the diagnostic writer | `diagnostic_status='missing_legacy'`; only the user-safe failure message, stage and timings are shown |
| EC-38 | Error text contains a secret format no pattern knows | Entropy redaction (RL-ADM-15 step 4) + read-time guard (RL-ADM-17) + canary tests; any residual hit is replaced by `[REDACTED_BY_ADMIN_GUARD]` and audited |
| EC-39 | Two private repositories shown to an admin | Labels `private · <repo-id8>` stay distinguishable by id; owner login/name never returned (RL-ADM-05) |
| EC-40 | Audit export would exceed 10 000 rows | Export is capped, response header `X-Truncated: true`, UI asks the admin to narrow filters |
| EC-41 | A user's auth account is hard-deleted | Audit rows remain (no FKs; label snapshots); their jobs cascade-delete, so `/admin/jobs/[id]` becomes 404 |
| EC-42 | Worker crashes while writing a diagnostic | The failure transaction rolls back as a whole; the reaper later fails the job as `WORKER_LOST` with a minimal diagnostic (G-4) |
| EC-43 | Admin searches by e-mail | Exact-match only; the typed address is never echoed and the result shows only the masked e-mail (RL-ADM-04) |
| EC-44 | The only admin is disabled/removed by direct SQL | App cannot do this (RL-ADM-06/21); recovery = run `grant-admin.mjs` for another verified user or insert the role via SQL; recorded by the role trigger |

## 5.21 Platform administration rules (RL-ADM)

Specification: [ADMIN_SPECIFICATION.md](ADMIN_SPECIFICATION.md). Thresholds live in `packages/config/admin.yaml`.

| ID | Rule |
|---|---|
| RL-ADM-01 | **Authority:** a caller is an administrator iff `public.is_admin()` is true (`user_roles.role='system_admin'` **and** `profiles.account_status='active'`). Evaluated on every request (web guard) and again inside every `admin_*` RPC (`admin_assert()`); never cached; never derived from JWT claims, cookies, `user_metadata` or request input. |
| RL-ADM-02 | **Data access:** administrators read/write only through the `admin_*` `SECURITY DEFINER` RPCs (user JWT). No admin RLS policies, no service-key reads for admin screens. The service key is used solely for Auth ban/unban sync. |
| RL-ADM-03 | **Pagination/filters:** `page ≥ 1`; `page_size` default 25, max 100; filter values validated against enums/UUIDs/ISO dates; sort keys from a fixed allow-list (`CASE`); anything else → `ADMIN_INVALID_FILTER` (422). |
| RL-ADM-04 | **E-mail:** every list/detail DTO carries `email_masked` = first 2 chars of the local part + `***@` + full domain. Full e-mail only via `admin_reveal_user_email` (audited every time, 5/min). E-mail search is exact-match, server-side, and never echoes the query. |
| RL-ADM-05 | **Repository labels:** public → `owner/name`; private → `private · <first 8 chars of repository uuid>`. `owner_login`, `name`, `html_url`, `description`, `validation_details` are never returned for private repositories (and `html_url/description/validation_details` never at all). |
| RL-ADM-06 | **Status change validation:** transitions are `active ↔ disabled` only; target must exist; target ≠ caller (`ADMIN_SELF_ACTION_FORBIDDEN`); target must not hold `system_admin` (`ADMIN_TARGET_PROTECTED`); `reason_code ∈ catalogue` and `reason_text` 10–500 chars after trim with control characters stripped; same-status = idempotent no-op (`changed:false`, no audit); profile row locked `FOR UPDATE`. |
| RL-ADM-07 | **Disable effects (one transaction, ordered):** lock profile → set `disabled` → `UPDATE analysis_jobs SET status='failed', stage='failed', failure_code='ACCOUNT_DISABLED', failure_message='Analysis cancelled because the account was disabled.', is_retriable=true, finished_at=now() WHERE user_id=… AND status='pending'` → write audit row (`before/after`, `meta.cancelled_jobs`). `processing` jobs are not touched. `claim_next_job()` skips owners that are not active. |
| RL-ADM-08 | **Enable effects:** set `active` → audit row. No job is re-queued automatically; `ACCOUNT_DISABLED` failures stay failed but retriable by their owner. |
| RL-ADM-09 | **Auth sync (post-commit):** disable → `auth.admin.updateUserById(id,{ban_duration:'876000h'})`; enable → `{ban_duration:'none'}`. Failure never rolls back the DB change; response `authSync:'failed'`; manual retry endpoint re-applies the **current** DB status and is audited (`auth_sync_retried`). |
| RL-ADM-10 | **Audit atomicity:** every mutating RPC and every sensitive read RPC writes exactly one audit row in the same transaction through `_admin_audit_write`; if the insert fails the whole RPC fails. |
| RL-ADM-11 | **Audit immutability & chain:** `UPDATE`, `DELETE`, `TRUNCATE` on `admin_audit_log` raise; `row_hash = sha256(prev_hash ‖ canonical_json(row minus prev_hash,row_hash))` computed in a `BEFORE INSERT` trigger under `pg_advisory_xact_lock(hashtext('admin_audit_chain'))`; `admin_verify_audit_chain()` recomputes and returns the first broken `seq`. |
| RL-ADM-12 | **Audit dedupe:** `job_diagnostic_viewed` is written at most once per (admin, job) per 10 minutes; `user_email_revealed`, status changes, exports, sync retries and guard events are never deduplicated. |
| RL-ADM-13 | **Job health definitions:** `stale` = `processing` ∧ heartbeat age > 120 s; `stuck` = (`processing` ∧ running > 15 min) ∨ (`pending` ∧ waiting > 10 min); `failure_rate = failed/(completed+failed)` by `finished_at` in the window; p50/p90 via `percentile_cont` over completed jobs. |
| RL-ADM-14 | **Health banner:** `healthy` (no stale, oldest pending ≤ 2 min) · `degraded` (any stale ∨ oldest pending > 10 min ∨ failure_rate > 30 % over ≥ 10 jobs) · `down` (pending > 0 ∧ no heartbeat/claim in 120 s). Worker liveness is *inferred* from job heartbeats and labelled as such. |
| RL-ADM-15 | **Write-time sanitization pipeline** (worker, ordered): (1) allow-list build from typed error/context, (2) path normalization (strip temp/home/drive prefixes, `\`→`/`, reject `..`, ≤ 300 chars, safe charset), (3) pattern redaction (`RL-SEC-01` list + JWT + Bearer/Basic + DB URLs + PEM + AWS/Stripe/Slack/Google keys + scanner provider signatures + `SECRET_ENV_NAMES` values), (4) entropy redaction (token ≥ 20 chars, Shannon ≥ 3.8), (5) e-mail/IP redaction, (6) caps (message 500, ≤ 12 stack frames × 160, JSON ≤ 8 KB), (7) final pattern + source-like assertion → `[REDACTED]`, `redaction.guard_hit=true`. |
| RL-ADM-16 | **Parse-family errors:** for `StaticAnalysisError` and TypeScript/parser diagnostics never store the message text (it may quote source); store `error_class`, diagnostic code, relative `path`, `line` only. |
| RL-ADM-17 | **Read-time guard:** every string in an admin DTO that originated from a job/diagnostic is re-scanned with `redactSensitiveText` + the extended patterns + the source-like-block detector (≥ 3 consecutive code-like lines, or a > 200-char line with ≥ 5 code tokens). Hit → `[REDACTED_BY_ADMIN_GUARD]`, `diagnostic_status='guard_filtered'`, audit `diagnostic_guard_triggered` (counts only). Guard exception → omit the diagnostic (fail closed). |
| RL-ADM-18 | **Hard exclusions:** tokens/ciphertext, `github_connections` columns, `.env` values, evidence snippets, snapshots/findings/graph/diagram/secret-scan data, other users' profile free text, raw IP or IP hash, `analysis_jobs.options`, `repositories.html_url/description/validation_details` are never present in any admin RPC output (test-enforced by key allow-list). |
| RL-ADM-19 | **Polling:** overview and jobs screens poll `/api/admin/jobs/summary` and `/api/admin/jobs` every 5 s only while `document.visibilityState==='visible'`; pause toggle; on error back off ×2 up to 60 s; stop on 401/403. |
| RL-ADM-20 | **CSV export:** `text/csv; charset=utf-8`, `Content-Disposition: attachment`, ≤ 10 000 rows (`X-Truncated` when capped), cells starting with `=`, `+`, `-`, `@`, tab or CR are prefixed with `'`, quotes escaped; export is audited. |
| RL-ADM-21 | **Role lifecycle:** admin roles are created/removed only by SQL or `scripts/grant-admin.mjs`; the script refuses unverified/disabled/profile-less targets and refuses to remove the last active admin; the `user_roles` trigger audits every change with `source='sql'`. |
| RL-ADM-22 | **Rate limits (per admin):** 60 req/min for admin APIs, 10/min for mutations, 5/min for e-mail reveal; exceeded → `429 RATE_LIMITED` (`{code,message,requestId}`), never counted as an audit event. |
