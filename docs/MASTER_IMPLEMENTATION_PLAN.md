# 8. Task Breakdown and Work Plan

**Contents:** [8.1 Planning rules](#81-planning-rules) · [8.2 WP0 Foundation](#82-wp0--foundation) · [8.3 WP1 Module 1](#83-wp1--module-1) · [8.4 WP2 Module 2](#84-wp2--module-2) · [8.5 WP3 Module 3](#85-wp3--module-3) · [8.6 WP4 Module 4](#86-wp4--module-4) · [8.7 WP5 Module 5](#87-wp5--module-5) · [8.7a WP13 Module 13](#87a-wp13--module-13) · [8.8 WPX Cross-cutting](#88-wpx--cross-cutting-acceptance) · [8.9 Team split](#89-two-person-split-and-parallel-work) · [8.10 Milestones](#810-milestones-and-review-gates) · [8.11 Progress checklist](#811-progress-checklist-100--phase-1)

## 8.1 Planning rules

- **Effort** = ideal focused person-days (pd). Multiply by ~1.3 for part-time FYP reality. Total below: **270 pd** (Person A ≈ 136, Person B ≈ 134) = 239 pd for Modules 1–5 + 31 pd for Module 13.
- **Owner**: A = web/GitHub/worker infrastructure/extraction support; B = core analysis, graph service, diagrams (see §8.9).
- **AI-agent execution order is strictly sequential** (M1 → M5) with review gates G1–G5 and documentation updates after each module; the two-person parallelism in §8.9 describes how human team members may overlap work. Shared prerequisites (WP0, `contracts`, fixtures, queue skeleton) are allowed early as "shared architectural dependency".
- Every task is done only when its **acceptance criteria** pass and `IMPLEMENTATION_PROGRESS.md` + module tracker are updated.
- Stretch-set work (ST) is marked in the Notes column; estimated stretch effort ≈ 30 pd (reduction candidate only with supervisor agreement).

## 8.2 WP0 — Foundation

| ID | Task | Inputs | Outputs | Effort | Deps | Owner | Acceptance |
|---|---|---|---|---|---|---|---|
| T-M0-01 | Monorepo scaffold: pnpm workspace, `apps/web`, `services/*`, `packages/*`, TS 5.9 `strict`, ESLint with brief-table rules (max-lines 300, max-lines-per-function 50, complexity 20, max-depth 4, max-params 4, no-explicit-any = error), Prettier, Jest | docs | runnable repo | 2 | — | A | `pnpm lint && pnpm typecheck && pnpm test` green in CI |
| T-M0-02 | Supabase project setup via CLI: link `uezfaiondgwlhirwotao`, `supabase/` folder, auth settings (email confirm on, redirect URLs, password policy, JWT expiry, refresh rotation), GitHub provider, custom SMTP | project ref, GitHub OAuth App (IN-04), secret key | configured project; `.env.local`; typed DB client | 1.5 | — | A | sign-up email delivered; `supabase db push` works |
| T-M0-03 | Design tokens + Stitch pipeline: export Tailwind theme from screen `node_3777899123899017934`, base UI primitives (Button, Input, Badge, Card, Tabs, Dialog, Toast, Table) | Stitch HTML (saved in `docs/design/stitch/`) | `packages/ui` tokens + primitives, Storybook-less demo page | 2 | T-M0-01 | A | primitives pass axe checks; tokens match Stitch values |
| T-M0-04 | Docker/compose: worker + graph-service Dockerfiles (Node 22, Python 3.12, Graphviz 12 pinned), `compose.yaml`, health checks | — | `docker compose up` | 1.5 | T-M0-01 | B | both services healthy |
| T-M0-05 | `packages/contracts` v0: JSON Schemas + generated TS/Pydantic types for `extraction`, `graph`, `gnn_export`, `diagram` | DATABASE §7–§10 | versioned schemas + validators | 2 | T-M0-01 | B | schema validation tests; Python and TS agree on a golden sample |
| T-M0-06 | CI: GitHub Actions (lint, typecheck, unit, pytest, jscpd ≤ 3 %, coverage gate ≥ 80 % on new code, gitleaks, pnpm audit) | T-M0-01 | workflows | 1 | T-M0-01 | B | PR gate works on a sample PR |
| T-M0-07 | Fixture scaffold + first fixtures F01, F02, F03 (see TESTING_AND_VALIDATION §9.1) and fixture loader | — | `fixtures/` | 2 | T-M0-01 | B | fixtures parse with `tsc`-free loader |
| T-M0-08 | `packages/config` default YAMLs (thresholds, roles, layers, violations, diagram options) + loader + hash | RULES §5.9/5.12/5.13 | config package | 1 | T-M0-05 | B | config hash stable; invalid YAML rejected |

## 8.3 WP1 — Module 1

| ID | Task | Inputs | Outputs | Effort | Deps | Owner | Acceptance |
|---|---|---|---|---|---|---|---|
| T-M1-01 | Migration: `profiles`, `universities` (+seed), `user_roles`, `auth_events`, `handle_new_user` trigger, helper functions, RLS + constraints (category immutability, recruiter opt-in check, university only for students) | DATABASE §2, §6 | migration + generated types | 2 | T-M0-02 | A | pgTAP RLS tests for these tables pass |
| T-M1-02 | Supabase SSR wiring, `proxy.ts` (refresh + gating: unauthenticated, unverified, onboarding incomplete, disabled), server `getUser()` helper | T-M1-01 | auth plumbing | 1.5 | T-M1-01 | A | protected route redirects correct in 4 states |
| T-M1-03 | Registration + email verification + category selection + validation errors | T-M1-02, T-M0-03 | `/register`, `/auth/callback` | 2 | T-M1-02 | A | M1-F01..F03 acceptance TC-M1-U/I/E |
| T-M1-04 | Sign-in, sign-out (local/all devices), session expiry handling, `expired` page | T-M1-02 | `/login`, sign-out menu | 1.5 | T-M1-02 | A | tampered/expired token rejected; sign-out terminates session |
| T-M1-05 | GitHub OAuth sign-in + denial/failure handling | T-M0-02 | button + callback logic | 1.5 | T-M1-02 | A | success creates session; denial creates none and shows error (ER-01/02) |
| T-M1-06 | Password recovery | T-M1-02 | `/forgot-password`, `/reset-password` | 1 | T-M1-02 | A | non-enumerating; single-use link; sessions revoked |
| T-M1-07 | Onboarding: username + category (if missing) + "Connect GitHub" prompt (skippable) | T-M1-03/05 | `/onboarding/*` | 1.5 | T-M1-05 | A | GitHub-signup user cannot reach app until category chosen |
| T-M1-08 | Profile view/edit, skills, username, visibility toggles, public profile page | T-M1-01 | `/settings/profile`, `/u/[username]` | 2.5 | T-M1-02 | A | M1-F13..F15, F18, F19 tests |
| T-M1-09 | University affiliation + leaderboard preference (server + DB constraints) | T-M1-08 | UI + API | 1 | T-M1-08 | A | recruiter rejected; non-student cannot set university |
| T-M1-10 | Rate limiting, `auth_events` writer, account-status enforcement | T-M1-02 | middleware + service | 1.5 | T-M1-02 | A | 6th failed login within window blocked; disabled user blocked |
| T-M1-11 | Stitch screens → React: login, register, reset, onboarding, profile/settings | Stitch MCP, T-M0-03 | components | 2.5 | T-M1-03 | A | visual parity review; axe clean |
| T-M1-12 | Landing page from Stitch + app shell (nav, layout, global states, error pages, responsive, a11y baseline) | Stitch HTML | SH-F01, F02, F06, F07, F09, F11 | 3 | T-M0-03 | A | Lighthouse a11y ≥ 95; 360–1920 px screenshots OK |
| T-M1-13 | M1 test suites: unit, RLS/pgTAP, Playwright e2e, SEC-2/SEC-4 tests | all M1 | tests | 2 | T-M1-10 | B | all TC-M1-* pass |
| T-M1-14 | Update docs/trackers, review gate **G1** | all | updated docs | 0.5 | T-M1-13 | A | G1 checklist signed |

## 8.4 WP2 — Module 2

| ID | Task | Inputs | Outputs | Effort | Deps | Owner | Acceptance |
|---|---|---|---|---|---|---|---|
| T-M2-01 | Migration: `github_connections`(+public view), `repositories`, `repository_commits`, `analysis_configs`, `analysis_jobs`, `analysis_job_events`, `claim_next_job()`, stale-job reaper, partial unique index, RLS | DATABASE §3–4 | migration | 2 | T-M1-01 | A | RLS matrix tests pass; claim function safe under concurrency test |
| T-M2-02 | Token crypto util (AES-256-GCM, key version) + column privileges | T-M2-01 | `lib/crypto` | 1 | T-M2-01 | A | round-trip, tamper, wrong-key tests |
| T-M2-03 | Connect/callback/disconnect/revoked detection/private upgrade | T-M2-02, OAuth App | `/api/github/*`, settings UI | 3 | T-M2-02 | A | M2-F01..F05 acceptance; canary token never leaks |
| T-M2-04 | GitHub client library: pagination, rate-limit layer, backoff, ETag/in-memory cache, error mapping, redirect-without-auth | T-M2-02 | `lib/github` | 2.5 | T-M2-02 | A | simulated 403/429/5xx cases pass; REL-6 ≥ 95 % simulated transient cases yield retriable state |
| T-M2-05 | Endpoints: repo list, import-by-URL, metadata, branches, commits | T-M2-04 | route handlers | 2.5 | T-M2-04 | A | PER-2: 95 % ≤ 5 s on test set (excl. throttling) |
| T-M2-06 | Validation engine RL-VAL-01..09 (+ DB-level guard) | T-M2-05 | `lib/validation` | 2.5 | T-M2-05, T-M0-07 | B | 40-case table passes; USE-3 100 % descriptive |
| T-M2-07 | Job creation API: commit pinning, quota/concurrency, duplicate prevention, reanalysis, retry | T-M2-06 | `/api/repositories/[id]/analyses` | 2 | T-M2-06 | A | duplicate returns existing job; rejected repos create 0 jobs |
| T-M2-08 | Worker skeleton: claim loop, heartbeat, stale recovery, stage runner, failure handler, redaction, temp mgmt, `analyze-local` CLI entry | T-M2-01, T-M0-04 | `services/worker` core | 3 | T-M2-01 | A | kill-worker test: job recovered, no partial snapshot (REL-5) |
| T-M2-09 | Source retrieval: tarball download, safe extraction, limits, cleanup | T-M2-08, T-M2-04 | `retrieval` stage | 2.5 | T-M2-08 | A | zip-slip/symlink/oversize tests pass; temp dir deleted on all paths |
| T-M2-10 | Job status: Realtime + polling fallback, status badges, stage/progress | T-M2-08 | UI hook | 1.5 | T-M2-08 | A | status shown equals DB state (UI-6) |
| T-M2-11 | Stitch screens → React: connect GitHub, import (URL + selector), repository list, repository detail/history, branch/commit pickers, reanalyze, archive/delete, errors | T-M2-05, Stitch | M2-F19..F22, F31 | 4 | T-M2-05 | A | USE-1 pilot: 4 of 5 testers import + start analysis unaided |
| T-M2-12 | Archive/restore + `delete_repository_data()` | T-M2-01 | SQL fn + UI | 1 | T-M2-01 | A | cascade delete verified, other users unaffected |
| T-M2-13 | Two-commit selection + `commit_comparisons` (ST) | T-M2-05 | M2-F23 | 2 | T-M2-07 | A | invalid pairs rejected; analyses triggered if missing |
| T-M2-14 | M2 test suites incl. mock GitHub server, rate-limit simulator, RLS matrix, canary tests | all M2 | tests | 3 | T-M2-09 | B | all TC-M2-* pass |
| T-M2-15 | Docs/trackers update; review gate **G2** | — | docs | 0.5 | T-M2-14 | A | G2 signed |

## 8.5 WP3 — Module 3

| ID | Task | Inputs | Outputs | Effort | Deps | Owner | Acceptance |
|---|---|---|---|---|---|---|---|
| T-M3-01 | Fixture library F01–F20 (TESTING_AND_VALIDATION §9.1) with expected-facts files | T-M0-07 | `fixtures/` | 3 | — | B | every fixture documented with expected counts |
| T-M3-02 | Discovery: filters, exclusions, test/config flags, tsconfig `extends/paths/baseUrl/references`, monorepo, routers, too-small flag | T-M3-01 | `discovery` | 4 | T-M3-01 | B | F10, F11, F12, F15 expected results exact |
| T-M3-03 | Tree-sitter wrapper (grammars, error detection, partial flag), parse-failure isolation | T-M3-02 | `parse` | 2 | T-M3-02 | B | F16 (broken file) skipped + logged, run continues |
| T-M3-04 | ts-morph project + symbol extraction (functions, components, hooks, classes, interfaces, types, imports/exports, directives) | T-M3-02 | `semantic` | 4 | T-M3-02 | B | symbol counts match fixture expectations 100 % |
| T-M3-05 | Import edge resolution: internal/external, aliases, type-only inferred, evidence, workspace packages | T-M3-04 | `edges/imports` | 3 | T-M3-04 | B | matches dependency-cruiser on fixtures 100 % (unexplained mismatches = 0) |
| T-M3-06 | LOC, cyclomatic, cognitive, structure metrics | T-M3-03 | `metrics` | 4 | T-M3-03 | B | CC/cognitive equal ESLint/sonarjs on fixture corpus; LOC equals `cloc` |
| T-M3-07 | Halstead, MI, comment density | T-M3-06 | `metrics` | 2 | T-M3-06 | B | golden values; MI formula re-implementation equal ±0.01 |
| T-M3-08 | TS hygiene + React/Next facts + props count | T-M3-04 | `metrics` | 1.5 | T-M3-04 | A | counts equal fixture goldens |
| T-M3-09 | Smell engine: thresholds config, rules SM-*, unused imports, fan-out | T-M3-06, T-M3-05 | `smells` | 3 | T-M3-07 | B | each rule fires at/just above threshold, not below |
| T-M3-10 | Coupling, cohesion (LCOM4, folder), depth, WMC, abstractness, TDR (ST parts) | T-M3-05, T-M3-09 | `metrics/graph` | 3 | T-M3-09 | B | hand-computed goldens on F01/F17 |
| T-M3-11 | Duplication via jscpd (ST) | T-M3-02 | `metrics/dup` | 1.5 | T-M3-02 | A | planted clone fixture detected, ratio equals expected |
| T-M3-12 | DB schema extraction: Prisma, Drizzle, SQL, TypeORM, Sequelize, Mongoose (ST) | T-M3-02 | `schema` | 4 | T-M3-02 | A | F05 + schema fixtures: entities/fields/relations exact |
| T-M3-13 | File-level cycle detection over runtime import edges (reused by graph-service later) | T-M3-05 | `analysis/cycles` | 1 | T-M3-05 | A | F03 yields expected SCC |
| T-M3-14 | Persistence: migration (`analysis_snapshots`, `file_metrics`, `code_symbols`, `findings`, `schema_*`), atomic persist stage, immutability triggers, RLS | T-M2-01, extraction output | DB + `persist` | 2.5 | T-M3-10 | A | failed persist leaves nothing; UPDATE blocked (RL-STORE-02) |
| T-M3-15 | Evidence API (live snippet ≤ 80 lines, owner only, no-store) | T-M3-14 | `/api/analyses/[id]/evidence` | 1.5 | T-M3-14 | A | non-owner 403; snippet not persisted |
| T-M3-16 | Stitch screens → React: analysis summary, file table + drawer, findings list, cycles, filters/search/sort | T-M3-14, Stitch | M3-F35..F37, F41 | 5 | T-M3-14 | A | USE-4 pilot: 4 of 5 find a file's CC + source reference unaided |
| T-M3-17 | Reference validation harness (ESLint complexity, sonarjs, cloc, depcruise) | T-M3-06 | `tests/reference` | 2.5 | T-M3-06 | A | CI job fails on divergence |
| T-M3-18 | Stage timers + benchmark set B1–B3 + PER-3 runs | T-M3-14 | report | 1.5 | T-M3-14 | A | 90 % ≤ 120 s on 500-file benchmark |
| T-M3-19 | M3 tests, docs/trackers, review gate **G3** | all | tests/docs | 2 | T-M3-18 | B | all TC-M3-* pass; G3 signed |

## 8.6 WP4 — Module 4

| ID | Task | Inputs | Outputs | Effort | Deps | Owner | Acceptance |
|---|---|---|---|---|---|---|---|
| T-M4-01 | `graph-service` skeleton: FastAPI, auth modes, contract validation, config loader, canonical JSON/hash utils | T-M0-04/05 | service | 2 | T-M3-14 | B | `/health`, schema validation, hash determinism tests |
| T-M4-02 | Relationship extractor: renders, hooks, context, inheritance, cross-file calls, barrel resolution (effective + factual) | T-M3-04 | `edges/*` | 5 | T-M3-05 | B | fixtures F13, F18 expected edges exact |
| T-M4-03 | Next.js roles, entry points, route-structure edges, execution zones | T-M3-02 | `edges/routes`, `roles` | 3 | T-M3-04 | B | F04, F12 expected roles/entries/wraps exact |
| T-M4-04 | API-call matching, server-action calls, unresolved handling | T-M4-03 | `edges/api` | 3 | T-M4-03 | B | matched vs unmatched cases exact; none guessed |
| T-M4-05 | DB-access detection (provenance), model linking, db/external nodes | T-M3-12, T-M4-02 | `edges/db` | 3.5 | T-M4-02 | A | F02, F05 expected DB edges; client→DB flagged |
| T-M4-06 | dependency-cruiser cross-check + mismatch categorisation | T-M3-05 | `depcruise` | 1.5 | T-M3-05 | A | report produced; fixtures 0 unexplained |
| T-M4-07 | Graph builder: nodes, edge merge, attributes, containment, unresolved | T-M4-01..04 | `graph/build` | 3 | T-M4-02 | B | merge-weight tests; no duplicate keys |
| T-M4-08 | Layer assignment engine + editable config | T-M4-07 | `layers` | 3 | T-M4-07 | B | F01 layering matches expected, unknown handling, conflict rules |
| T-M4-09 | Violation engine + matrix + MIXED_HANDLER + FEATURE_INTERNALS + scores | T-M4-08 | `violations` | 3 | T-M4-08 | B | F02 critical, F01 zero violations, each rule fixture exact |
| T-M4-10 | Node features NF-01..89 + normalization (P/Z/B) | T-M4-09 | `features` | 2.5 | T-M4-09 | B | feature vector length 89; normalization properties tests |
| T-M4-11 | Graph analysis: cycles, centrality, god, dead, chain/density/components, modularity, ratios, barrel cycles, findings, repo vector RV-01..55 | T-M4-10 | `analysis` | 4 | T-M4-10 | B | hand-checked goldens on F01, F03, F13 |
| T-M4-12 | Integrity validation, graph hash, GNN export, viz export, Storage upload | T-M4-11 | `export` | 2.5 | T-M4-11 | B | determinism: 3 runs same `graph_hash`; export schema valid |
| T-M4-13 | Persistence: `graph_*` tables, extended atomic persist, immutability, RLS | T-M3-14, T-M4-12 | DB + persist | 2.5 | T-M4-12 | A | failed graph ⇒ job failed, no rows (ER-09) |
| T-M4-14 | Graph diff + compatibility rules (ST) | T-M4-13 | `diff` | 2.5 | T-M4-13 | B | known pair F21: exact added/removed/changed |
| T-M4-15 | Headless batch CLI (ST) | T-M4-13 | `cli` | 1.5 | T-M4-13 | B | analyze repo URL → exports without UI |
| T-M4-16 | `GraphCanvas` (Cytoscape), node/edge inspectors, Graph tab (Stitch M6 screen) | T-M4-13, Stitch | M4-F51..F53 | 6 | T-M4-13 | A | FR6.3/6.6/6.7 e2e; ≥ 30 fps pan/zoom at 1 000 nodes |
| T-M4-17 | Expected-graph goldens for F01–F13, F18, F21 | T-M3-01 | `fixtures/**/expected` | 3 | T-M4-07 | B | goldens reviewed by both members |
| T-M4-18 | M4 tests, PER-4 timing, docs/trackers, review gate **G4** | all | tests/docs | 3.5 | T-M4-16 | B(2.5)+A(1) | 90 % graph jobs ≤ 30 s (≤ 500 files); G4 signed |

## 8.7 WP5 — Module 5

| ID | Task | Inputs | Outputs | Effort | Deps | Owner | Acceptance |
|---|---|---|---|---|---|---|---|
| T-M5-00 | **Approval gate:** present PROP-1..4, collect approval, record in progress doc | DIAGRAM spec §6.0 | approval | 0.5 | G4 | A+B | recorded `G5-approval = approved` before any M5 code |
| T-M5-01 | Generator framework: definition model, availability engine, options + hash, notes/legend builder, **evidence verifier** | T-M5-00 | `diagrams/` core | 4 | T-M5-00 | B | verifier rejects injected fake node/edge; unavailable reasons exact |
| T-M5-02 | Layout/render: Graphviz engine adapter, deterministic positions, SVG + PNG + legend + metadata footer | T-M5-01 | `layout`, `render` | 3.5 | T-M5-01 | B | same input ⇒ byte-identical SVG over 3 runs |
| T-M5-03 | Wave-1 builders: DG-01, 02, 04, 05, 09 | T-M5-02 | builders | 6 | T-M5-02 | B | fixtures contain only snapshot nodes/edges; layer bands order exact |
| T-M5-04 | Scaling engine: grouping, cap 150, expand/collapse options, filters, truncation notes | T-M5-03 | `scale` | 3 | T-M5-03 | B | over-cap fixture ⇒ ≤ 150 nodes + visible note |
| T-M5-05 | Diagram persistence/cache + API (`/api/diagrams`) with user-JWT passthrough | T-M5-01, T-M4-13 | route + SQL | 2 | T-M5-01 | A | cache hit; non-owner denied |
| T-M5-06 | Viewer UI: type selector (supported only), detail level, filters panel, legend, color modes, states (Stitch M6) | T-M5-05 | M5-F16..F22, F28 | 6 | T-M5-05 | A | all states visible and distinct |
| T-M5-07 | Interactions: zoom/pan/fit, search, neighbourhood, path highlight, inspector integration, keyboard | T-M5-06, T-M4-16 | M5-F23..F27 | 3.5 | T-M5-06 | A | INT-01..INT-12 checklist passes |
| T-M5-08 | Export: SVG/PNG/Mermaid/DOT, metadata, secret/source scanner, export log | T-M5-02 | `export` | 3 (B) + 0.5 (A UI) | T-M5-04 | B+A | exports open in browser/Mermaid CLI/Graphviz; scanner blocks canary |
| T-M5-09 | Wave-2 builders: DG-03, 06, 07, 08, 10, 11, 12 (ST) | T-M5-04, T-M3-12, T-M4-05 | builders | 7 | T-M5-03 | B | availability + content tests per type |
| T-M5-10 | Comparison: engine, overlay, summary, incompatible handling, pair UI (ST) | T-M4-14, T-M2-13 | M5-F34..F37 | 3 (B) + 3 (A) | T-M5-09, T-M4-14 | B+A | F21 colours/counts exact; incompatible case shows message |
| T-M5-11 | Diagram fixtures + goldens (8 fixture types + over-cap) | T-M3-01 | tests | 2.5 | T-M5-03 | B | each fixture scenario from M5 testing guidelines automated |
| T-M5-12 | Accessibility/keyboard/loading/failure polish | T-M5-07 | UX | 2 | T-M5-07 | A | axe clean, keyboard-only walkthrough passes |
| T-M5-13 | M5 tests, perf, docs/trackers, review gate **G5** | all | tests/docs | 1.5 (A) + 1.5 (B) | T-M5-12 | A+B | all TC-M5-* pass; G5 signed |

## 8.7a WP13 — Module 13

Specification: [ADMIN_SPECIFICATION.md](ADMIN_SPECIFICATION.md) · tracker: [modules/MODULE_13.md](modules/MODULE_13.md). Module 13 joined Phase 1 on 2026-12-11 (owner decision); it consumes only `G1`/`G2` foundations (profiles, roles, jobs, diagnostics), never analysis results.

| ID | Task | Inputs | Outputs | Effort | Deps | Owner | Acceptance |
|---|---|---|---|---|---|---|---|
| T-M13-00 | **Approval gate:** present `PROP-A..H` (weights, read-only jobs, private-repo masking, disabled-user messaging, disable side-effects, e-mail reveal, inferred liveness, MFA/step-up), record decision | ADMIN_SPECIFICATION, MODULE_13 §2 | approval | 0.5 | G2 | A+B | `G13-approval = approved` recorded before any M13 code |
| T-M13-01 | Migration part 1: `admin_action` enum, `admin_audit_log`, `_admin_audit_write`, append-only + hash-chain triggers, `audit_user_roles_change`, `auth_event_type` value, indexes, `admin_assert` | DATABASE §14 | migration + types | 1.5 | T-M13-00 | A | immutability and role-trigger tests pass |
| T-M13-02 | User RPCs: `admin_user_stats`, `admin_list_users`, `admin_get_user`, `admin_reveal_user_email` | T-M13-01 | SQL + DTO schemas | 2 | T-M13-01 | A | exact key allow-list; authz matrix |
| T-M13-03 | Job RPCs: `admin_job_summary`, `admin_list_jobs`, `admin_get_job`, `admin_failure_breakdown` | T-M13-01 | SQL | 2 | T-M13-01 | B | seeded goldens exact; `ADM-PER-2..4` |
| T-M13-04 | `admin_set_account_status`; `claim_next_job` skips disabled owners; `reap_stale_jobs` diagnostic; audit RPCs (`list`, `export`, `verify`) | T-M13-01 | SQL | 1.5 | T-M13-01 | A | atomicity, guardrails, claim tests |
| T-M13-05 | Worker diagnostics: `diagnostics/*`, `recordJobFailure` (replaces `failJob`), redacted console logging, `warn/error` events, canary tests | RL-ADM-15/16 | worker code + tests | 3 | — | B | fault injection ≥ 99 % diagnostics; 0 canary leaks |
| T-M13-06 | Web foundation: `requireAdmin`, rpc wrapper, nav item, `proxy.ts` `/admin`, rate limit, error catalogue, `contracts/admin.ts`, `grant-admin.mjs`, `admin.yaml` | T-M13-02 | code | 2 | T-M13-02 | A | non-admin gets 404/403 |
| T-M13-07 | Users UI + API (list, filters, drawer, stats, reveal) via Stitch | T-M13-06 | SCR-12 | 3.5 | T-M13-06 | A | FE-1 e2e |
| T-M13-08 | Enable/disable flow + Auth ban sync + retry | T-M13-04, 07 | code | 2 | T-M13-07 | A | `TC-M13-E-01`, `I-07/08` |
| T-M13-09 | Jobs UI + API + polling + health banner | T-M13-03, 06 | SCR-13 | 3 | T-M13-06 | A | `TC-M13-E-03` |
| T-M13-10 | Job detail + diagnostic card + payload guard | T-M13-05, 09 | SCR-14 | 2.5 (A 1.5 + B 1.0) | T-M13-09 | A+B | guard + canary tests |
| T-M13-11 | Audit viewer + CSV export + chain verify | T-M13-04, 06 | SCR-15 | 2 | T-M13-06 | A | `TC-M13-U-07`, `I-10/18` |
| T-M13-12 | Overview + failure analytics + support summary *(stretch)* | T-M13-09 | SCR-11 | 1.5 | T-M13-09 | A | KPIs equal RPC data |
| T-M13-13 | Tests: web/worker unit, `scripts/test-module13-db.mjs`, Playwright e2e, axe, perf seeding | all M13 | tests | 3.5 | T-M13-11 | B | all `TC-M13-*` pass |
| T-M13-14 | Docs/trackers update; review gate **G13** | — | docs | 0.5 | T-M13-13 | A | G13 signed |

## 8.8 WPX — Cross-cutting acceptance

| ID | Task | Outputs | Effort | Owner | Acceptance |
|---|---|---|---|---|---|
| T-X-01 | Playwright E2E suites; usability sessions (USE-1…USE-6); accessibility audit | reports | 4 | A+B | targets in TESTING_AND_VALIDATION §9.9 met |
| T-X-02 | Reliability & performance campaign (REL-1/2/3/5/6, PER-2/3/4, PER-1/6 on shell/snapshot retrieval) | report | 2 | B | numbers recorded |
| T-X-03 | Security campaign (RLS matrix, canary, session, import validation) | report | 2 | A | 100 % criteria met |
| T-X-04 | Documentation finalisation, demo rehearsal, handover package validation (HO-01..HO-11) | docs, demo video/script | 2 | A+B | DEFINITION_OF_DONE all checked |

## 8.9 Two-person split and parallel work

| Person | Focus | Effort |
|---|---|---|
| **A** | Web app (all UI via Stitch), Supabase auth/RLS, GitHub integration, worker infrastructure (queue, retrieval), persistence, DB-access/schema extraction, reference-validation harness, viewer/interactions | ≈ 115 pd |
| **B** | Foundations (contracts, config, CI, Docker), validation engine, discovery/parsing/metrics/smells, relationship extraction, graph service (layers, violations, features, analysis, diff), diagram generator/layout/export | ≈ 124 pd |

Parallel runs: (1) B starts WP3 core (T-M3-01…T-M3-10) against local fixtures through the `analyze-local` entry while A finishes WP1/WP2; (2) UI tasks by A overlap with B's backend tasks within each module (UI uses seeded snapshots produced from real fixture runs, not fake data); (3) B's Python graph-service work (T-M4-07…12) overlaps A's persistence and `GraphCanvas`; (4) T-M5-01…04 (B) overlap T-M5-05…07 (A) after the approval gate. Hard sequencing: T-M2-08 → T-M2-09 → worker integration of M3; T-M3-14 → T-M4-13; T-M4-13 → T-M5-05; G4 → T-M5-00. Module 13: G2 → T-M13-00 → T-M13-01 → T-M13-02/03/04 → T-M13-06 → UI tasks; T-M13-05 (worker diagnostics) is independent and may run in parallel; T-M13-10 needs T-M13-05 and T-M13-09.

Suggested timeline (effort-weeks at 5 pd/person-week; scale to calendar): W1–2 WP0 · W2–6 WP1 (A) / W2–9 WP3 core (B) · W6–11 WP2 (A) · W9–15 WP3 persistence/UI (A) · W10–19 WP4 · W19–23 WP5 · W23–25 WPX and handover.

## 8.10 Milestones and review gates

| Milestone | Target (effort-week) | Exit criteria |
|---|---|---|
| **MS-0** Foundation | W2 | T-M0-* done; CI green; Supabase configured |
| **MS-1 / G1** Module 1 | W6 | All M1 features done; TC-M1-* pass; docs updated |
| **MS-2 / G2** Module 2 | W11 | Import → validated → queued → worker retrieves → job status visible; TC-M2-* pass |
| **MS-3 / G3** Module 3 | W15 | Real repo analysed; metrics/findings visible; reference validation passes; PER-3 measured |
| **MS-4 / G4** Module 4 | W19 | Graph stored, viewer works, determinism proven, PER-4 measured |
| **G5-approval** | before W19 end | PROP-1..4 approved |
| **MS-5 / G5** Module 5 | W23 | 12 diagram types (or documented unavailable), comparison, exports; TC-M5-* pass |
| **G13-approval** | before WP13 | `PROP-A..H` approved ([MODULE_13 §2](modules/MODULE_13.md)) |
| **MS-5b / G13** Module 13 | W26 | All M13 Must features; TC-M13-* + TC-SEC-07..09 pass; canary 0 leaks; docs updated |
| **MS-6** Phase 1 acceptance | W28 | DEFINITION_OF_DONE complete (incl. Module 13); demo done; handover verified |

Gate checklist (each Gn): features implemented vs tracker; tests passed; docs updated (module file, progress, technical decisions, issues); no feature marked done without evidence; demo of the module on real data.

## 8.11 Progress checklist (100 % = Phase 1 = 30 % of project)

| Block | Weight toward Phase 1 | How its % is computed |
|---|---|---|
| Module 1 | 9 % | Σ(weight of **Done** features) / Σ(weight of all M1 features) × 9 |
| Module 2 | 13 % | same (× 13) |
| Module 3 | 20 % | same (× 20) |
| Module 4 | 22 % | same (× 22) |
| Module 5 | 20 % | same (× 20) |
| Module 13 | 10 % | same (× 10; 40 features, weighted score 108) |
| Cross-cutting acceptance (T-X-01..04) | 6 % | 1.5 % each task |
| **Total** | **100 %** | |

Feature weight: Must = 3, Should = 2, Could = 1. A feature is **Done** only when: implemented, its test cases pass, documentation updated. Shell features (SH-*) are counted inside the module that delivers them: SH-F01, F02, F06, F07, F09, F10, F11 → Module 1; SH-F03, F08 → Module 2; SH-F04, F05 → Module 3. The live table is in [IMPLEMENTATION_PROGRESS.md](IMPLEMENTATION_PROGRESS.md).

Whole-project view: Phase 1 complete ⇒ 30 % of GitUni; Phase 2 (Modules 6–12) carries the remaining 70 %. **Weights above are proposed (`PROP-A`, `OQ-16`) — they re-base the earlier 10/15/22/25/22/6 split to make room for Module 13 and take effect when `G13-approval` is recorded.**
