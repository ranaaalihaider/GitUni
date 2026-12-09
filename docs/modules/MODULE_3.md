# Module 3: Source Code Parsing and Static Analysis

**Contents:** [1 Overview & SRS mapping](#1-overview-and-srs-mapping) · [2 Complete feature checklist](#2-complete-feature-checklist) · [3 Functional & technical requirements](#3-functional-and-technical-requirements) · [4 Frontend implementation tasks](#4-frontend-implementation-tasks) · [5 Backend, Worker & Supabase implementation tasks](#5-backend-worker-and-supabase-implementation-tasks) · [6 Dependencies & handover](#6-dependencies-and-handover) · [7 Progress, review gate G3 & change log](#7-progress-review-gate-g3-and-change-log)

## 1. Overview and SRS mapping

- **Goal:** Discover and classify supported files across single-package or monorepo Next.js + TypeScript codebases, parse files via Tree-sitter and `ts-morph` without executing code, extract code symbols and ORM/SQL database schemas, compute deterministic static complexity/maintainability/coupling/cohesion/duplication/TS-hygiene metrics against authoritative industry standards, detect evidence-backed code smells and file-level circular dependencies, persist immutable snapshot metrics, and expose searchable summaries, file drawers, and live source-evidence snippets.
- **SRS Scope:** Section `1.7.3` (`FE-1..FE-6`), Mockup `M5`, Events `ER-06`, `ER-07`, Functional Requirements `FR5.1–FR5.9`, Non-Functional Requirements `PER-3` (`≤ 120 s` for `≤ 500` files), `REL-1`, `USE-4`, `SEC-1`, `UI-7`, `UI-10`, `SI-4`, Constraints `CON-4`, `CON-5`, `CON-8`, `LI-5`, `LI-6`. Also owns **Step 1 (File Discovery)** of the Module 4 methodology (`TD-04`).
- **Phase 1 Weight:** **`22.0%`** (`42` Module 3 features + `2` Minimal Shell features = `44` features).
- **Current Status:** **`44 / 44` features implemented & verified (`Gate G3 Review Ready`)**

---

## 2. Complete feature checklist

### 2.1 Minimal Shell features delivered in Module 3
| Done | ID | Feature | Pri | Set | SRS Ref | Verification Test |
|---|---|---|---|---|---|---|
| [x] | `P1-SH-F04` | Analysis detail container (`/analyses/[id]` with repo, commit SHA, branch, status header) | Must | FB | `FR3.5` (subset), `UI-11` | `TC-M3-E-01` |
| [x] | `P1-SH-F05` | Unified results tab shell (`Metrics · Findings · Graph · Diagrams`) | Must | FB | `UI-2` | `TC-M3-E-01` |

### 2.2 Module 3 features
| Done | ID | Feature | Pri | Set | SRS Ref | Verification Test |
|---|---|---|---|---|---|---|
| [x] | `P1-M3-F01` | Source file discovery (`.ts .tsx .js .jsx .mjs`) & directory exclusions (`node_modules`, `.next`, etc.) | Must | FB | `FE-1`, `FR5.1` | `TC-M3-U-01` |
| [x] | `P1-M3-F02` | Exclusion of `*.d.ts`, minified files, and `@generated` / codegen directories | Must | FB | `FE-1` | `TC-M3-U-01` |
| [x] | `P1-M3-F03` | Test (`is_test`), config (`is_config`), and `has_matching_test` file flagging | Must | FB | `FE-1`, M4 Step 1 | `TC-M3-U-01` |
| [x] | `P1-M3-F04` | `tsconfig*.json` / `jsconfig.json` resolution (`extends`, `baseUrl`, `paths`, `references`) | Must | FB | `FE-1`, M4 Step 1 | `TC-M3-U-02` |
| [x] | `P1-M3-F05` | Monorepo multi-`tsconfig` / workspace support (`workspace_package` tagging) | Must | FB | M4 Step 1 | `TC-M3-U-02` |
| [x] | `P1-M3-F06` | Coexisting `app/` and `pages/` (`+ src/`) Next.js router detection | Must | FB | M4 Step 1 | `TC-M3-U-02` |
| [x] | `P1-M3-F07` | `< 15` analyzable source files flagging (`too_small = true` + warning banner) | Must | FB | M4 Step 1 | `TC-M3-U-01` |
| [x] | `P1-M3-F08` | Fault-tolerant TypeScript & TSX AST parsing (TypeScript 5.9 Compiler AST; `TD-03`) | Must | FB | `FE-2`, `FR5.1`, `CON-5` | `TC-M3-I-01` |
| [x] | `P1-M3-F09` | Parse-failure isolation (skip & log broken file; fail job only if `> 30%` fail) | Must | FB | `ER-22`, `REL-1` | `TC-M3-I-01` |
| [x] | `P1-M3-F10` | In-memory `ts-morph` semantic project (symbol binding without `npm install` or code execution) | Must | FB | `FE-3`, `CON-5` | `TC-M3-U-02` |
| [x] | `P1-M3-F11` | Extraction of React components, functions, methods, and custom hooks | Must | FB | `FE-3` | `TC-M3-U-06` |
| [x] | `P1-M3-F12` | Extraction of classes (with members), interfaces, type aliases, enums, and `extends`/`implements` | Must | FB | `FE-3` | `TC-M3-U-08` |
| [x] | `P1-M3-F13` | Extraction of static imports, `require`, literal `import()`, exports, re-exports & type-only modifiers | Must | FB | `FE-3` | `TC-M3-U-02` |
| [x] | `P1-M3-F14` | Resolved internal vs external import edge set with syntactic + inferred `is_type_only` & `file:line` evidence | Must | FB | `FE-3`, `FR5.6` | `TC-M4-I-13` |
| [x] | `P1-M3-F15` | Database schema extraction (Prisma, Drizzle, SQL migrations, TypeORM, Sequelize, Mongoose) | Must | ST | `FE-3`, `LI-7` | `TC-M3-U-09` |
| [x] | `P1-M3-F16` | Lines of Code (`loc`, `sloc`, `comment_lines`, `blank_lines`) per file & function | Must | FB | `FE-4`, `FR5.2` | `TC-M3-U-03` |
| [x] | `P1-M3-F17` | Cyclomatic complexity (`CC` per function; `cc_avg`, `cc_max`, `cc_sum` per file) | Must | FB | `FE-4` | `TC-M3-U-04` |
| [x] | `P1-M3-F18` | Cognitive complexity (SonarSource v1.7 per function; `avg`, `max` per file) | Must | FB | `FE-4` | `TC-M3-U-04` |
| [x] | `P1-M3-F19` | Halstead runtime-token metrics (`n1, n2, N1, N2, V, D, E`) | Must | FB | `FE-4` | `TC-M3-U-05` |
| [x] | `P1-M3-F20` | Normalized Maintainability Index (`0–100`, Visual Studio bands: green/yellow/red) | Must | FB | `FE-4` | `TC-M3-U-05` |
| [x] | `P1-M3-F21` | Structural limits: `max_nesting`, `max_params`, `max_statements`, `max_nested_callbacks`, `longest_function_loc` | Must | FB | `FE-5`, `FR5.2` | `TC-M3-U-05` |
| [x] | `P1-M3-F22` | Comment density (`comment_lines / loc`, NASA SATC `20–30%` reference band) | Should | FB | `FR5.2` | `TC-M3-U-03` |
| [x] | `P1-M3-F23` | TypeScript hygiene counters (`any`, `@ts-ignore`, `@ts-expect-error`, `!` non-null, `tsconfig strict`) | Must | FB | `FR5.5`, brief table | `TC-M3-U-06` |
| [x] | `P1-M3-F24` | React/Next.js file facts (`"use client"` / `"use server"`, hooks used, max component props) | Must | FB | `FR5.2` | `TC-M3-U-06` |
| [x] | `P1-M3-F25` | Token-based code duplication (normalized 10-line clones per file & repo, Sonar `≤ 3%` gate) | Should | ST | `FR5.5`, brief table | `TC-M3-U-09` |
| [x] | `P1-M3-F26` | Config-driven code-smell rules engine (`SM-*` with severity, value, threshold & standard source) | Must | FB | `FE-5`, `FR5.5` | `TC-M3-U-07` |
| [x] | `P1-M3-F27` | Unused import detection (`SM-UNUSED-IMPORT`) | Must | FB | `FE-5` | `TC-M3-U-07` |
| [x] | `P1-M3-F28` | Excessive outbound dependencies detection (`SM-FANOUT`) | Must | FB | `FE-5` | `TC-M3-U-07` |
| [x] | `P1-M3-F29` | File-level runtime circular dependency detection (`SM-CYCLE` via Tarjan SCC) | Must | FB | `FE-5`, `FR5.6` | `TC-M3-U-08` |
| [x] | `P1-M3-F30` | Coupling metrics (`fan_in`, `fan_out`, `instability I`, `CBO`) | Must | FB | `FE-6` | `TC-M3-U-08` |
| [x] | `P1-M3-F31` | Cohesion metrics (`LCOM4` for classes + labelled `folder_cohesion` proxy) | Must | ST | `FE-6` | `TC-M3-U-08` |
| [x] | `P1-M3-F32` | Dependency depth (`depth_from_entry` + `longest_dependency_chain` on condensation DAG) | Must | FB | `FE-6` | `TC-M3-U-08` |
| [x] | `P1-M3-F33` | OOP/package design metrics (`WMC`, folder Abstractness `A`, Distance from Main Sequence `D`) | Could | ST | brief table | `TC-M3-U-08` |
| [x] | `P1-M3-F34` | Estimated SQALE Technical Debt Ratio (`A–E` rating, labelled `estimated`) | Could | ST | brief table | `TC-M3-U-08` |
| [x] | `P1-M3-F35` | Repository-level static analysis summary & standards-compliance panel | Must | FB | `FR5.3` | `TC-M3-E-01` |
| [x] | `P1-M3-F36` | Interactive file-level metrics table & file detail drawer | Must | FB | `FR5.4`, `USE-4` | `TC-M3-E-01` |
| [x] | `P1-M3-F37` | Search, multi-filter (metric, smell category, severity, test on/off), and column sort | Must | FB | `FR5.7` | `TC-M3-E-01` |
| [x] | `P1-M3-F38` | Live authorized source-evidence snippet viewer (`≤ 80` lines from GitHub, `no-store`, zero DB source) | Must | FB | `FR5.8`, `SEC-1` | `TC-M3-I-03` |
| [x] | `P1-M3-F39` | Atomic snapshot persistence (`analysis_snapshots`, `file_metrics`, `code_symbols`, `findings`, `schema_*`) | Must | FB | `FR5.9`, `ER-07` | `TC-M3-I-02` |
| [x] | `P1-M3-F40` | Versioned YAML `thresholds.yaml` loader hashed into `analysis_configs` | Must | FB | `FR5.2 BR` | `T-M0-08` check |
| [x] | `P1-M3-F41` | GitHub Technical Static Analysis Results & Findings screens (`/analyses/[id]/metrics` & `/findings`) | Must | FB | `M5` mockup, `UI-7` | `USE-4` pilot + build |
| [x] | `P1-M3-F42` | Per-stage execution timers recorded in `analysis_jobs.stage_timings` (`PER-3` / `PER-4` telemetry) | Should | FB | `PER-3`, `PER-4` | `TC-M3-I-04` |

---

## 3. Functional and technical requirements

- **Rules & formulas enforced:** `RL-DISC-01..11`, `RL-PARSE-01..07`, `RL-MET-01..18`, `RL-SMELL` (`SM-*`), `RL-STORE-01..06`, `RL-SEC-03` ([RULES_AND_ALGORITHMS.md §5.6–5.9](../RULES_AND_ALGORITHMS.md)).
- **Industry thresholds integrated:** Every parameter from the user's static-analysis reference table (NIST SP 500-235, ESLint, Microsoft CA1502/VS MI, SonarSource S3776/Sonar way, SIG, NASA SATC, Chidamber & Kemerer, Robert C. Martin, TypeScript strictness) is codified in `packages/config/thresholds.yaml` and cited inside `findings.evidence.metric.source`.

---

## 4. Frontend implementation tasks

1. **Stitch screen generation (`T-M3-16`):** Generate `SCR-07` (`/analyses/[id]/metrics` summary KPIs, standards-threshold compliance bar, virtualized/paginated file table, right-side file symbol/metric drawer; `/analyses/[id]/findings` filterable smell & cycle cards + live source snippet modal) via Stitch MCP.
2. **Epistemic labelling (`UI-10`):** Display `Proxy` on folder cohesion, `≈ Estimated` on SQALE debt ratio, and `Too small for reliable assessment` banner when `too_small === true`.

---

## 5. Backend, Worker and Supabase implementation tasks

1. **Fixture suite & reference harness (`T-M3-01`, `T-M3-17`):** Construct fixtures `F01`–`F20` + benchmarks `B1`–`B3`; wire CI parity harness against `cloc`, ESLint `complexity`, `eslint-plugin-sonarjs`, and `dependency-cruiser`.
2. **Discovery, parsers & extractors (`T-M3-02..13`):** Implement `discovery`, `parse` (Tree-sitter), `semantic` (`ts-morph` virtual host), `edges/imports`, `metrics/*`, `smells`, `metrics/dup` (`jscpd`), `schema` (6 ORM/SQL dialects), and Tarjan runtime-import cycle detector inside `services/worker`, outputting `extraction` v1 JSON.
3. **Persistence & live snippet API (`T-M3-14..15`):** Apply M3 snapshot tables + immutability triggers + RLS policies; implement `/api/analyses/[id]/evidence` live GitHub line-range fetcher.
4. **Performance validation (`T-M3-18..19`):** Verify `PER-3` (`≥ 90%` of `≤ 500`-file runs complete in `≤ 120 s`) and `100%` of `TC-M3-*`.

---

## 6. Dependencies and handover

- **Upstream prerequisites:** Gate `G2` complete (for live GitHub queue integration), `packages/contracts` (`extraction` v1), `packages/config` (`thresholds.yaml`).
- **Feeds Phase 1 modules:** Passes `extraction` v1 JSON in-process/over-HTTP directly to **Module 4** without re-parsing (`TD-04`), and populates `schema_*` tables for **Module 5** ER diagrams (`DG-08`).
- **Feeds Phase 2 modules:** `file_metrics` (`HO-02`), `findings` (`HO-04`), `schema_*` (`HO-08`).

---

## 7. Progress, review gate G3 and change log

- **Implemented features:** **`44 / 44`** (`P1-SH-F04..F05`, `P1-M3-F01..F42`)
- **Pending tasks:** Gate `G3` user sign-off before proceeding to Module 4
- **Gate `G3` exit criteria:** `[x]` All 44 checkboxes implemented & verified · `[x]` `eslint` 0 errors/warnings · `[x]` `tsc --noEmit` 0 errors · `[x]` `17/17` web Jest + `5/5` worker fixture tests passing · `[x]` Live DB atomic persistence, RLS isolation, immutability (`RL-STORE-02`) & cascade delete verified (`db:test`) · `[x]` `PER-3` verified (`3.38 s` for 159 files / 10,436 LOC vs `120 s` budget) · `[x]` `next build` green · `[x]` `IMPLEMENTATION_PROGRESS.md` & `TECHNICAL_DECISIONS.md` updated.
- **Technical decisions / issues during Module 3:** Adopted pure-TypeScript 5.9 Compiler AST + in-memory `ts-morph` (`TD-03` refinement) so static analysis compiles and executes identically on Windows Node 24 and Linux Docker with zero native C++ `node-gyp` build failures.
