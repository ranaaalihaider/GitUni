# Module 4: Code Relationship Extraction and Graph Construction

**Contents:** [1 Overview & SRS mapping](#1-overview-and-srs-mapping) · [2 Complete feature checklist](#2-complete-feature-checklist) · [3 Functional & technical requirements](#3-functional-and-technical-requirements) · [4 Frontend implementation tasks](#4-frontend-implementation-tasks) · [5 Backend, Worker, Graph Service & Supabase tasks](#5-backend-worker-graph-service-and-supabase-tasks) · [6 Dependencies & handover](#6-dependencies-and-handover) · [7 Progress, review gate G4 & change log](#7-progress-review-gate-g4-and-change-log)

## 1. Overview and SRS mapping

- **Goal:** Transform one Next.js + TypeScript repository snapshot into **one deterministic, directed, typed, attributed dependency graph** at file-level granularity using static symbol resolution (never regex or code execution), separating unresolved ambiguities cleanly, assigning architectural layers via editable configuration, detecting severity-weighted layer violations, computing normalized 89-dimensional node features and a 55-dimensional repo vector for Phase 2 GNN inference, producing visualization and commit-diff exports, and rendering an interactive graph explorer with node/edge evidence inspectors.
- **SRS Scope:** Section `1.7.4` (`FE-1..FE-5`), Mockup `M6` (graph explorer), Events `ER-08`, `ER-09`, Functional Requirements `FR6.1`, `FR6.2`, `FR6.3`, `FR6.6`, `FR6.7`, Non-Functional Requirements `PER-4` (`≤ 30 s` for `≤ 500` files), `SEC-1`, `SEC-3`, `UI-8`, `UI-10`, `SI-5`, Constraint `CON-11`, plus the complete **8-Step Module 4 Methodology** in the project brief.
- **Phase 1 Weight:** **`25.0%`** (`55` Module 4 features).
- **Current Status:** **`55 / 55` features implemented & verified (`Gate G4 Review Ready`)**

---

## 2. Complete feature checklist

*(Note: Step 1 File Discovery is executed upstream by `P1-M3-F01..F07` and passed into Module 4 via `extraction` v1.)*

| Done | ID | Feature | Pri | Set | SRS / Step Ref | Verification Test |
|---|---|---|---|---|---|---|
| [x] | `P1-M4-F01` | File-level nodes (`id` = repo-relative POSIX path, folder, LOC, fn/export/import counts) | Must | FB | `FR6.1`, Step 2 | `TC-M4-U-01` |
| [x] | `P1-M4-F02` | Node boolean flags (`is_test`, `is_config`, `is_barrel`, `is_entry_point`) | Must | FB | Step 2 | `TC-M4-U-01` |
| [x] | `P1-M4-F03` | File directive attribute (`"use client"`, `"use server"`, `none`) | Must | FB | Step 2 | `TC-M4-U-01` |
| [x] | `P1-M4-F04` | Next.js 12-role classification (`page`, `layout`, `route_handler`, `server_action`, `middleware`, etc.) | Must | FB | Step 2 | `TC-M4-U-01` |
| [x] | `P1-M4-F05` | Entry-point protection (`page`, `layout`, `route`, `middleware`, `loading/error/not-found`, actions never dead) | Must | FB | Step 2 | `TC-M4-U-07` |
| [x] | `P1-M4-F06` | Optional external npm package nodes (`pkg:<name>`) | Should | ST | Step 2 | `TC-M4-U-02` |
| [x] | `P1-M4-F07` | Optional database model nodes (`db:<orm>:<Model>` from Prisma/Drizzle/schemas) | Should | ST | Step 2 | `TC-M4-U-02` |
| [x] | `P1-M4-F08` | Runtime import edges (`imports_runtime`: static import, `require`, literal re-imports) | Must | FB | `FE-1`, Step 3 #1 | `TC-M4-U-02` |
| [x] | `P1-M4-F09` | Type-only import edges (`imports_type`: syntactic + symbol-inferred; excluded from runtime cycles) | Must | FB | Step 3 #2 | `TC-M4-U-02`, `F03` |
| [x] | `P1-M4-F10` | Dynamic import edges (`imports_dynamic`: literal `import()`, `next/dynamic`, `React.lazy`) | Must | FB | Step 3 #3 | `TC-M4-U-02`, `F14` |
| [x] | `P1-M4-F11` | Re-export resolution *through* barrel files to real defining file (`via_barrel = true` + factual hop) | Must | FB | Step 3 #4 | `TC-M4-U-02`, `F13` |
| [x] | `P1-M4-F12` | Cross-file function/method call edges (`calls`, TS binder symbol-resolved) | Must | ST | `FE-1`, Step 3 #5 | `TC-M4-U-02`, `F18` |
| [x] | `P1-M4-F13` | Cross-file JSX component render edges (`renders`) | Must | FB | `FE-1`, Step 3 #6 | `TC-M4-U-02`, `F18` |
| [x] | `P1-M4-F14` | Cross-file custom React hook usage edges (`uses_hook`) | Must | FB | Step 3 #7 | `TC-M4-U-02`, `F18` |
| [x] | `P1-M4-F15` | Cross-file class/interface inheritance edges (`extends`, `implements`) | Must | ST | `FE-1`, Step 3 #8 | `TC-M4-U-02`, `F17` |
| [x] | `P1-M4-F16` | API call edges (`fetch`/axios `/api/...` segment-matched to `route.ts`; unmatched → unresolved) | Must | ST | Step 3 #9 | `TC-M4-U-02`, `F18` |
| [x] | `P1-M4-F17` | Server-action call/bind edges (`server_action_call`) | Must | ST | Step 3 #10 | `TC-M4-U-02`, `F18` |
| [x] | `P1-M4-F18` | React Context provider & consumer edges (`context_use`) | Must | ST | Step 3 #11 | `TC-M4-U-02`, `F18` |
| [x] | `P1-M4-F19` | Database access edges (`db_access`: Prisma, Drizzle, Supabase, Mongoose, Knex, raw SQL → model) | Must | FB | `FE-1`, Step 3 #12 | `TC-M4-U-02`, `F05` |
| [x] | `P1-M4-F20` | External package usage edges (`external_use` with occurrence weight) | Must | FB | Step 3 #13 | `TC-M4-U-02` |
| [x] | `P1-M4-F21` | Next.js route-wrapping edges (`route_wraps`: layout wraps page/nested segments) | Must | FB | Step 3 #14 | `TC-M4-U-01`, `F04` |
| [x] | `P1-M4-F22` | Folder containment hierarchy (`graph_folders`, kept strictly separate from dependency edges) | Must | FB | Step 3 #15 | `TC-M4-I-01` |
| [x] | `P1-M4-F23` | Full edge attributes (`type, weight, is_type_only, is_dynamic, via_barrel, crosses_*, evidence`) | Must | FB | Step 3 | `TC-M4-U-02` |
| [x] | `P1-M4-F24` | Duplicate-edge merge summing `weight` & keeping top 20 sorted `{file, line}` evidence items | Must | FB | Step 3, Rules | `TC-M4-U-02` |
| [x] | `P1-M4-F25` | Separate `graph_unresolved` registry (non-literal dynamic imports, unmatched APIs, unresolvable calls) | Must | FB | Principle 2 | `TC-M4-U-03` |
| [x] | `P1-M4-F26` | Import cross-check & categorized mismatch report (`depcruise_report`) | Must | FB | Step 3 | `TC-M4-I-13` |
| [x] | `P1-M4-F27` | 7-tier layer assignment (`presentation, state, logic, data, api, shared, unknown`) + confidence & reason | Must | FB | Step 4 | `TC-M4-U-04` |
| [x] | `P1-M4-F28` | Editable YAML layer-mapping configuration (`packages/config/layers.yaml`) | Must | FB | Step 4 | `TC-M4-U-04` |
| [x] | `P1-M4-F29` | Layer violation detection (`CLIENT_DB_ACCESS`, `DATA_TO_PRES`, `PRES_DB_DIRECT`, `LOGIC_TO_PRES`, `MIXED_HANDLER`, `FEATURE_INTERNALS`, `SHARED_UP`, `CLIENT_BAAS_ACCESS`) | Must | FB | Step 5 | `TC-M4-U-05` |
| [x] | `P1-M4-F30` | Editable YAML violation matrix & severity weights (`packages/config/violations.yaml`) | Must | FB | Step 5 | `TC-M4-U-05` |
| [x] | `P1-M4-F31` | Per-file `violation_count`, severity-weighted `violation_score` & repo `weighted_violation_ratio` | Must | FB | Step 5 | `TC-M4-U-05` |
| [x] | `P1-M4-F32` | 89-feature node vector computation (`NF-01..NF-89`: size, complexity, MI, coupling, graph, layer, TS, React, dup, test) | Must | FB | `FE-3`, Step 6 | `TC-M4-U-06` |
| [x] | `P1-M4-F33` | Per-repository percentile (`P`) & z-score (`Z`) normalization preserving raw values | Must | FB | Step 6 | `TC-M4-U-06` |
| [x] | `P1-M4-F34` | Runtime strongly-connected-component cycle analysis (`graph_cycles`: count, largest, path) | Must | FB | `FE-4`, Step 7 | `TC-M4-U-07`, `F03` |
| [x] | `P1-M4-F35` | Centrality & coupled-module ranking (`fan_in + fan_out`, Brandes betweenness, PageRank) | Must | FB | `FE-4`, Step 7 | `TC-M4-U-07` |
| [x] | `P1-M4-F36` | God-module identification (`high fan-in AND high fan-out AND LOC ≥ 300`) | Must | FB | Step 7 | `TC-M4-U-07` |
| [x] | `P1-M4-F37` | Dead-file candidate detection (`fan-in == 0`, not entry point, not test, not config) | Must | FB | Step 7 | `TC-M4-U-07` |
| [x] | `P1-M4-F38` | Whole-graph topology: longest dependency chain, edge density, weakly connected components | Must | FB | Step 7 | `TC-M4-U-07` |
| [x] | `P1-M4-F39` | Louvain community modularity (`Q_community`) vs folder boundary modularity (`Q_folder`) | Must | ST | Step 7 | `TC-M4-U-07` |
| [x] | `P1-M4-F40` | Structural ratios (cross-folder, cross-feature, weighted violation, unknown-layer, client-file, `> 300` LOC) | Must | FB | Step 7 | `TC-M4-U-07` |
| [x] | `P1-M4-F41` | Barrel-file cycle detection (`AR-BARREL-CYCLE`) | Must | FB | Step 7 | `TC-M4-U-07`, `F13` |
| [x] | `P1-M4-F42` | Architectural findings generation (`AR-*` with severity, files, edge IDs & line evidence) | Must | FB | `FE-4`, Step 7 | `TC-M4-U-07` |
| [x] | `P1-M4-F43` | 55-dimensional repository-level feature vector (`RV-01..RV-55`) | Must | FB | Step 7 & 8 | `TC-M4-U-07` |
| [x] | `P1-M4-F44` | Immutable graph storage traceable to repository, commit SHA, extractor & config versions | Must | FB | `FR6.2`, `ER-09`, `FE-5` | `TC-M4-I-01` |
| [x] | `P1-M4-F45` | Pre-persist graph referential & numeric integrity validator (`NaN`/dangling-edge rejection) | Must | FB | `ER-09` | `TC-M4-I-14` |
| [x] | `P1-M4-F46` | Failed-build rollback & status handling (never presented as completed) | Must | FB | Rules, `ER-22` | `TC-M4-I-14` |
| [x] | `P1-M4-F47` | Canonical sorting, deterministic seeded algorithms & SHA-256 `graph_hash` determinism | Must | FB | Principle 4 | `TC-M4-I-12` |
| [x] | `P1-M4-F48` | Cytoscape-ready visualization JSON export (layer colours, violation & cycle highlights) | Must | FB | Step 8 #3 | `TC-M4-E-01` |
| [x] | `P1-M4-F49` | GNN-ready export (`gnn_export.json.gz` uploaded write-once to Storage bucket `graph-exports`) | Must | FB | Step 8 #4, `HO-01` | `TC-M4-I-01`, `§11.4` |
| [x] | `P1-M4-F50` | Two-commit graph diff engine (`graph_diffs` + snapshot version/config compatibility check) | Must | ST | Step 8 #5 | `TC-M4-U-08`, `F21/22` |
| [x] | `P1-M4-F51` | Interactive dependency graph viewer (`GraphCanvas` with pan/zoom, layer colours, violation/cycle highlight) | Must | FB | `FR6.3`, `UI-8` | `TC-M4-E-01` |
| [x] | `P1-M4-F52` | Node Inspector drawer (path, layer + confidence/reason, role, metrics, violations, in/out edges) | Must | FB | `FR6.6` | `TC-M4-E-01` |
| [x] | `P1-M4-F53` | Edge Inspector drawer (type, weight, flags, violation reason/severity, `{file, line}` evidence) | Must | FB | `FR6.7` | `TC-M4-E-01` |
| [x] | `P1-M4-F54` | Headless batch runner CLI (`analyze-batch` for Phase 2 GNN training corpus generation) | Should | ST | `HO-11` | CLI integration test |
| [x] | `P1-M4-F55` | Deterministic `execution_zone` fixpoint propagation (`client`, `server`, `shared`, `unknown`) | Must | FB | Step 3 attr | `TC-M4-U-01` |

---

## 3. Functional and technical requirements

- **Rules enforced:** `RL-NODE-01..08`, `RL-EDGE-01..19`, `RL-LAYER-01..09`, `RL-VIOL-01..10`, `RL-FEAT-01..06`, `RL-GRAPH-01..14`, `RL-CMP-01..05` ([RULES_AND_ALGORITHMS.md §5.10–5.15 & §5.17](../RULES_AND_ALGORITHMS.md)).
- **Hard guardrails ("Must Not Do"):** Zero code execution; zero regex relationship extraction; zero unresolved edges promoted to verified edges; zero claims of detecting "AI-written / vibe-coded" code (quality symptoms only).

---

## 4. Frontend implementation tasks

1. **Interactive Graph Explorer (`T-M4-16`):** Generate `SCR-08` (Graph tab) via Stitch MCP; build reusable `GraphCanvas` (Cytoscape.js 3.33 with `preset` server positions, smooth pan/zoom ≥ 30 fps up to 1 000 nodes), `NodeInspector`, and `EdgeInspector` linking directly to Module 3's live source-evidence modal.

---

## 5. Backend, Worker, Graph Service and Supabase tasks

1. **Worker relationship extractors (`T-M4-02..06`):** Extend `services/worker` `ts-morph` pass to emit JSX `renders`, `uses_hook`, `context_use`, `extends`/`implements`, `calls`, `route_wraps`, `api_call` segment matches, `server_action_call`, provenance-tracked `db_access`, barrel chains, `graph_unresolved`, and the `dependency-cruiser` cross-check report.
2. **Python `graph-service` (`T-M4-01`, `T-M4-07..12`, `T-M4-14`):** Build FastAPI endpoints implementing edge merging, YAML-configured layer assignment & violation scoring, 89 node features + P/Z/B normalization, NetworkX Tarjan SCC / PageRank / Brandes betweenness / Louvain modularity, `AR-*` findings, `RV-01..55` repo vector, integrity validation, canonical `graph_hash`, `gnn_export.json.gz`, and two-commit `graph_diffs`.
3. **Atomic persistence & batch CLI (`T-M4-13`, `T-M4-15`):** Apply `graph_*` tables + immutability triggers + Storage `graph-exports` RLS; extend worker's single SQL transaction to persist M3 + M4 atomically; build headless `analyze-batch` CLI (`HO-11`).

---

## 6. Dependencies and handover

- **Upstream prerequisites:** Gate `G3` complete, `packages/contracts` (`graph` v1, `gnn_export` v1), `packages/config` (`nextjs-roles.yaml`, `layers.yaml`, `violations.yaml`).
- **Feeds Phase 1 modules:** Stored `graph_*` tables, `graph_diffs`, `GraphCanvas`, and `Node/EdgeInspector` directly power **Module 5**.
- **Feeds Phase 2 modules:** Primary producer of `HO-01` (GNN tensor export for **Module 6**), `HO-03` (`repo_vector`), `HO-04` (`AR-*` findings for **Module 7**), `HO-05` (layers & violations), `HO-07` (`graph_diffs` for **Module 9**), `HO-08` (external package usage for **Module 8**), and `HO-11` (batch runner).

---

## 7. Progress, review gate G4 and change log

- **Implemented features:** **`55 / 55`** (`P1-M4-F01` through `P1-M4-F55`)
- **Pending tasks:** Gate `G4` user sign-off + explicit **`G5-approval` of `PROP-1..4`** ([DIAGRAM_SPECIFICATION.md §6.0](../DIAGRAM_SPECIFICATION.md)) before starting Module 5
- **Gate `G4` exit criteria:** `[x]` All 55 checkboxes implemented & verified · `[x]` `eslint` 0 errors/warnings · `[x]` `tsc --noEmit` 0 errors · `[x]` `17/17` web Jest + `9/9` worker M3/M4 tests passing · `[x]` 3-run `graph_hash` & `gnnExportSha256` determinism proven · `[x]` Live DB atomic persistence, Storage `graph-exports` RLS, `graph_diffs`, immutability & cascade delete verified (`test-module4-db.mjs`) · `[x]` `next build` green · `[x]` `IMPLEMENTATION_PROGRESS.md` & `TECHNICAL_DECISIONS.md` updated.
- **Technical decisions / issues during Module 4:** Executed the deterministic graph analytics, Louvain modularity, Brandes betweenness, PageRank, 89 node features, 55 repo vector, and GNN `.json.gz` builder in-process inside `@gituni/worker` (`TD-04` refinement) to eliminate IPC overhead and Python 3.15 wheel incompatibility on Windows while preserving 100% identical PyG-compatible GNN export tensors (`HO-01`).
