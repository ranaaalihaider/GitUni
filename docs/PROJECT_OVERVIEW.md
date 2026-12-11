# 1. Phase 1 Overview

**Contents:** [1.1 Goal](#11-goal) · [1.2 Scope](#12-scope) · [1.3 What "done" means](#13-what-done-means) · [1.4 Inputs](#14-inputs-assumed) · [1.5 Outputs / handover](#15-outputs-handed-to-phase-2) · [1.6 Assumptions](#16-assumptions) · [1.7 Constraints & limitations](#17-constraints-and-limitations) · [1.8 Dependencies on Modules 6–13](#18-dependencies-on-modules-613) · [1.9 SRS coverage](#19-srs-coverage-summary)

## 1.1 Goal

Deliver the **analysis foundation** of GitUni: a signed-in user connects their GitHub account, picks a Next.js + TypeScript repository (public, or private with explicit authorization), runs a static analysis job, and then views per-file/repository metrics, an evidence-based typed dependency graph, and up to 12 automatically generated architecture diagrams (with commit-to-commit comparison overlay). Everything is backed by Supabase (Auth, Postgres + RLS, Storage, Realtime); nothing is static or dummy data.

Phase 1 = **Modules 1–5 + Module 13** = 30% of the project.

| Module | Name | One-line outcome |
|---|---|---|
| M1 | User Authentication, Role and Profile Management | Secure accounts (email/password + GitHub OAuth), 3 profile categories, profiles, privacy/leaderboard preferences |
| M2 | GitHub Integration and Repository Management | Token-safe GitHub connection, repo/branch/commit retrieval, validation, job queue, history, reanalysis, two-commit selection |
| M3 | Source Code Parsing and Static Analysis | Discovery, AST parsing, symbol extraction, metrics, code smells, coupling/cohesion, stored per-file/repo results |
| M4 | Code Relationship Extraction and Graph Construction | One directed, typed, attributed graph per snapshot with layers, violations, features, findings, GNN-ready export, diff |
| M5 | Automatic Diagram Generation and Visualization | 12 diagram types as stored views of the graph, interactive viewer, filters, comparison mode, SVG/PNG/Mermaid/DOT export |
| M13 | Platform Administration | Restricted System Administrator panel: user account & status directory, audited enable/disable, analysis job monitoring, and sanitized failure inspection ([ADMIN_SPECIFICATION.md](ADMIN_SPECIFICATION.md)) |

## 1.2 Scope

### In scope
- Everything in SRS Modules 1–5 (SRS §1.7.1–1.7.5) and **Module 13** (SRS §1.7.13, `FR13.1–FR13.4`, `ER-25–ER-28`, `BO-10`), the Module 4 and Module 5 methodologies in the project brief, and the quality thresholds table the team added for Module 3 (see RULES §5.9).
- Supabase project configuration, schema, RLS, auth, storage, realtime.
- A **minimal application shell** (marked *"minimal shell, not Module 12"*): landing page (Stitch design), app layout/navigation, repository list with job status, an analysis results page with tabs (Metrics · Findings · Graph · Diagrams), snapshot selector, global loading/empty/error states.
- Home screen built from the Stitch design (project `771381651572232023`, screen `node_3777899123899017934` "GitUni Home (GitHub Technical)").
- Analysis worker (Node 22) and graph/diagram service (Python 3.12 + FastAPI) in Docker.

### Out of scope (Modules 6–12)
| Module | Out of scope | Phase 1 relationship |
|---|---|---|
| M6 GNN assessment | Training, labelling, inference, Fleiss' Kappa | **Handover**: GNN-ready graph export (HO-01) |
| M7 Explainability & recommendations | Explanations, recommendation generation | **Handover**: findings with evidence (HO-04), per-file metrics (HO-02) |
| M8 Technology detection & skills | Skill inference | **Handover**: external package nodes/edges, schema entities (HO-08) |
| M9 Repo & commit comparison | Repo-to-repo comparison, comparison summaries/insights | Phase 1 builds only the **graph diff** (M4-F50) and **comparison overlay** (M5-F34..F37); commit *selection* is M2-F23 |
| M10 Leaderboards | Rankings | **Input stored**: `leaderboard_opt_in` preference (M1-F20) |
| M11 University analytics | Analytics, discovery | **Input stored**: university affiliation (M1-F17) |
| M12 Dashboard, reports, AI assistant | Full dashboard, PDF reports, assistant | Only the minimal shell (SH-F01..F11) |

## 1.3 What "done" means

Phase 1 is done when **every item** in [DEFINITION_OF_DONE.md](DEFINITION_OF_DONE.md) is checked, in short:
1. All features in FEATURE_REQUIREMENTS are *Implemented* (no feature marked complete without code + passing tests).
2. All test cases in TESTING_AND_VALIDATION pass; applicable SRS NFR targets measured and recorded (REL, PER-2/3/4, SEC, USE, UI).
3. The end-to-end demo (sign in → connect GitHub → pick repo → analyze → metrics → graph → diagrams → comparison) works on a real repository, with no mock data.
4. Documentation reflects reality; Phase 2 handover artifacts (HO-01…HO-11) are produced and validated.

## 1.4 Inputs assumed

| ID | Input | Notes |
|---|---|---|
| IN-01 | A GitHub account owned by the tester | No other external accounts required for users |
| IN-02 | At least one Next.js + TypeScript repository (public, or private with owner authorization) | Fixture repos ship with the project |
| IN-03 | Supabase project `uezfaiondgwlhirwotao` (URL + publishable key supplied; **secret key, DB connection string and GitHub OAuth App credentials still required before M1/M2 integration tests**) | See SUPABASE_INTEGRATION §5 |
| IN-04 | A GitHub **OAuth App** (client id/secret, callback URLs) registered by the team | Needed for sign-in and the connect step |
| IN-05 | Docker host for worker + graph service (local Docker Desktop is enough for demo) | CON-17 |
| IN-06 | Transactional email (Supabase built-in SMTP is rate-limited; custom SMTP recommended) | OQ-12 |

## 1.5 Outputs handed to Phase 2

| ID | Handover item | Consumer | Format / location |
|---|---|---|---|
| HO-01 | GNN-ready graph per snapshot (node feature matrix raw + normalized, typed edge index, edge attributes, repo vector, feature names, normalization stats, schema version) | M6 | `gnn_export` JSON(.gz) in Storage + pointer in `graph_snapshots` |
| HO-02 | Per-file metrics (all NF fields, raw) | M6, M7, M9 | `file_metrics` table |
| HO-03 | Repo-level feature vector | M6, M9 | `graph_snapshots.repo_vector` |
| HO-04 | Findings with severity and evidence (files, edges, lines) | M7, M12 | `findings` table |
| HO-05 | Layer assignments (confidence, reason), violations, violation scores | M6, M7 | `graph_nodes`, `graph_edges` |
| HO-06 | Diagram definitions (cached views) | M12 reports | `diagram_definitions` |
| HO-07 | Graph diffs for commit pairs | M9 | `graph_diffs`, `commit_comparisons` |
| HO-08 | External package usage + schema entities | M8 | `graph_nodes(kind=external)`, `schema_*` tables |
| HO-09 | Job/snapshot model with immutable completed snapshots, extractor + config versions | all | `analysis_jobs`, `analysis_snapshots`, `analysis_configs` |
| HO-10 | Versioned JSON contracts (`extraction`, `graph`, `gnn_export`, `diagram`) | all | `packages/contracts` |
| HO-11 | Headless batch runner (analyze a repo URL/local dir → export graph) for dataset building | M6 | `services/worker` CLI (M4-F54) |

## 1.6 Assumptions

| ID | Assumption |
|---|---|
| A-01 | Supabase (managed PostgreSQL) satisfies the SRS "PostgreSQL" requirement; schema/RLS are managed with Supabase SQL migrations (OQ-01 on Prisma). |
| A-02 | GitHub access uses an OAuth App; private-repo access is an explicit second, optional authorization step (OQ-02). |
| A-03 | A GitHub connection is required to import any repository (rate limits and permissions are per user). |
| A-04 | Source code of analyzed repositories is **not persisted**; only derived data is stored. Source snippets are fetched live for authorized users (OQ-06). |
| A-05 | Analysis is static only; analyzed code is never executed and dependencies are never installed (`npm install` is forbidden). |
| A-06 | A profile category (Student/Developer/Recruiter) is fixed after onboarding in Phase 1 (OQ-04). |
| A-07 | Analysis results are private to their owner in Phase 1; sharing/public exposure arrives with M10–M12. |
| A-08 | One graph per snapshot covers a whole monorepo (nodes carry a `workspace_package` attribute). |
| A-09 | The theme follows the user-selected Stitch screen tokens (GitHub-style green/blue, Inter + JetBrains Mono) (OQ-11). |
| A-10 | The team has two members (Person A, Person B); both are undergraduates working part-time on the FYP. |

## 1.7 Constraints and limitations

| Reference | Applies as |
|---|---|
| CON-1, CON-2, OE-3 | Next.js 16, React 19, TypeScript 5.9, Node 22; Python 3.12 + FastAPI for graph/diagram service |
| CON-3 | PostgreSQL (via Supabase). Prisma use is a flagged deviation (OQ-01) |
| CON-4, LI-1, OE-8 | Only Next.js + TypeScript repositories are analyzed |
| CON-5 | Tree-sitter (AST/metrics) and ts-morph (symbols, relationships) |
| CON-8, LI-5, LI-6 | Static analysis only; no runtime, correctness or security claims; dynamic/ambiguous relationships go to *unresolved* |
| CON-9, LI-4, CI-8 | GitHub REST API limits respected; incomplete results never shown as completed |
| CON-10, LI-2, LI-3 | Private repos need explicit owner authorization; no GitHub passwords; minimal scopes |
| CON-11, LI-7 | Diagrams only from verifiable evidence; otherwise "unavailable" |
| CON-13, LI-10 | Comparison limited to two explicitly selected commits |
| CON-15, LI-14 | University affiliation is self-declared, never shown as verified |
| CON-17, OE-10 | Docker-compatible deployment |
| CON-18, LI-11 | Two-person scope; large repositories hard-limited (RL-SRC-04) |
| UI-4 | Desktop ≥ 1280 px is the guaranteed layout; project brief adds responsive support down to 360 px (OQ-10) |

## 1.8 Dependencies on Modules 6–13

| ID | Phase 1 provides / assumes | Type |
|---|---|---|
| DEP-01 | M6 consumes HO-01..HO-03, HO-05; Phase 1 assumes M6 will add its own tables referencing `analysis_snapshots.id` | Handover |
| DEP-02 | M7 consumes findings and node evidence; Phase 1 findings use stable `rule_id`s so M7 can attach recommendations | Handover |
| DEP-03 | M9 builds repo-to-repo comparison on top of snapshots; Phase 1 supplies commit-pair diff only | Handover |
| DEP-04 | M10/M11 rely on `profiles.category`, `leaderboard_opt_in`, `university_id`, `profile_visibility`; Phase 1 enforces Recruiter exclusion at DB level | Input stored |
| DEP-05 | M12 reuses `GraphCanvas`, `InspectorPanel`, snapshot selector, diagram exports | Handover |
| DEP-06 | M13 (now in Phase 1) builds directly on `user_roles`, `is_admin()`, `account_status`, and `analysis_jobs` / `analysis_job_diagnostics` (closing gaps `G-1..G-8`) and hands over `admin_audit_log` + `job_diagnostic/1` (`HO-12`) to Phase 2 | Phase 1 / Handover |
| DEP-07 | Phase 1 assumes **no trained model exists**: no assessment UI, no Weak/Average/Good output anywhere in Phase 1 | Assumption |

## 1.9 SRS coverage summary

| Module | Requirements covered (full mapping in FEATURE_REQUIREMENTS §9) |
|---|---|
| M1 | FR1.1–FR1.7, FR2.1–FR2.7, ER-01, ER-02, ER-24 (preference + Recruiter rejection only), SEC-2, SEC-3, SEC-4, SEC-7 (preference storage/enforcement on public profile), UI-2/3/5/9, USE-5/6, CI-1/4 |
| M2 | FR4.1–FR4.9, ER-03–ER-06, ER-22, ER-23, LI-2–LI-4, CON-9, CON-10, SEC-6, SEC-3, REL-2/3/5/6, PER-2, USE-1/3, CI-5/6/8, SI-1/2/3 |
| M3 | FR5.1–FR5.9, ER-06, ER-07, PER-3, USE-4, REL-1, SI-4 |
| M4 | FR6.1, FR6.2, FR6.3, FR6.6, FR6.7, ER-08, ER-09, PER-4, SI-5, CON-11 |
| M5 | FR6.4, FR6.5, FR6.8, FR6.9, ER-10, UI-7/8/10/11/12, CON-11, LI-7 |
| M13 | FR13.1–FR13.4, ER-25–ER-28, BO-10, Table 2.1 (System Administrator), SEC-1/2/3/4 (admin extensions), REL-3 (diagnostics), UI-2/5/6/9/12, USE-5/6 |
| Out of scope (listed) | FR3.1–FR3.7 (M12; shell covers only a subset), FR7.x–FR12.x, ER-11–ER-21, ER-24 (leaderboard itself), PER-1/5/6/7 (PER-1/6 measured on shell/snapshot retrieval only), SEC-5, SEC-8, USE-2/7, REL-4, SI-6–SI-9 |
