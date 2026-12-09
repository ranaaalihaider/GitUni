# Module 5: Automatic Diagram Generation and Visualization

**Contents:** [1 Overview & SRS mapping](#1-overview-and-srs-mapping) · [2 Pre-coding approval gate (`G5-approval`)](#2-pre-coding-approval-gate-g5-approval) · [3 Complete feature checklist](#3-complete-feature-checklist) · [4 Functional & technical requirements](#4-functional-and-technical-requirements) · [5 Frontend implementation tasks](#5-frontend-implementation-tasks) · [6 Backend, Graph Service & Supabase tasks](#6-backend-graph-service-and-supabase-tasks) · [7 Dependencies & handover](#7-dependencies-and-handover) · [8 Progress, review gate G5 & change log](#8-progress-review-gate-g5-and-change-log)

## 1. Overview and SRS mapping

- **Goal:** Generate 12 deterministic, evidence-verified software architecture diagrams as pure read-only views over stored Module 4 graph snapshots (and Module 3 database-schema tables for ER diagrams), automatically summarizing graphs above 150 nodes via expandable folder/community groups, supporting interactive inspection, filtering, neighbourhood focus, two-commit before/after comparison overlays, and secret-scanned SVG, PNG, Mermaid, and Graphviz DOT exports with full legend and commit metadata.
- **SRS Scope:** Section `1.7.5` (`FE-1..FE-6`), Mockup `M6`, Event `ER-10`, Functional Requirements `FR6.4`, `FR6.5`, `FR6.8`, `FR6.9`, Non-Functional Requirements `SEC-1`, `SEC-3`, `USE-5`, `USE-6`, `UI-7..UI-12`, Constraints `CON-11`, `LI-7`, `LI-10`, plus the complete **Module 5 Specification** in the project brief.
- **Phase 1 Weight:** **`22.0%`** (`41` Module 5 features).
- **Current Status:** **`41 / 41` features implemented & verified (`Gate G5 Complete — Phase 1 100%`)**

---

## 2. Pre-coding approval gate (`G5-approval`)

Per the Module 5 brief (*"DELIVERABLES TO PROPOSE BEFORE CODING … Show these first and wait for approval before implementing"*), **no Module 5 implementation code may be written until the four proposals in [DIAGRAM_SPECIFICATION.md §6.0](../DIAGRAM_SPECIFICATION.md) are approved**:

1. **`PROP-1`:** The 12 diagram types (`DG-01..DG-12`) and their exact availability / `unavailable` reason rules.
2. **`PROP-2`:** The `diagram` v1 JSON data structure (`nodes, edges, groups, panels, unresolved, notes, legend, stats, summary, metadata`).
3. **`PROP-3`:** Server-side deterministic Graphviz layout strategies per diagram type (`dot` tree/hierarchical/layered clusters, `circo` cycle rings, seeded `fdp` dense graphs).
4. **`PROP-4`:** Default summary detail, 150-node cap auto-grouping, expand/collapse drill-down, filters, and mandatory truncation notes.

- **Approval status:** `[x] Approved by user on 2026-12-09` (`T-M5-00`).

---

## 3. Complete feature checklist

| Done | ID | Feature | Pri | Set | SRS / Type Ref | Verification Test |
|---|---|---|---|---|---|---|
| [x] | `P1-M5-F01` | `DG-01` Folder Structure diagram (tree with file counts, optional layer/risk marks; always available) | Must | FB | `FE-1`, `FR6.4` | `TC-M5-I-01` |
| [x] | `P1-M5-F02` | `DG-02` Dependency diagram (directed imports, thickness = weight, type-only hidden/dashed; always available) | Must | FB | `FE-2` | `TC-M5-I-02` |
| [x] | `P1-M5-F03` | `DG-03` Component / Module diagram (feature/community boxes, aggregated edge counts, public entry `index`) | Must | ST | `FE-2` | `TC-M5-I-03` |
| [x] | `P1-M5-F04` | `DG-04` Component Composition diagram (JSX render + hook tree from layouts/pages; server vs client marks) | Must | FB | `FE-3` | `TC-M5-I-04` |
| [x] | `P1-M5-F05` | `DG-05` Route / Page Structure diagram (App/Pages route tree, layouts, dynamic/group segments, API routes, middleware) | Must | FB | `FE-3` | `TC-M5-I-05`, `F04` |
| [x] | `P1-M5-F06` | `DG-06` Class diagram (classes/interfaces, `extends`/`implements`, members; requires `≥ 3` related) | Must | ST | `LI-7`, `FR6.4` | `TC-M5-I-06`, `F07/F17` |
| [x] | `P1-M5-F07` | `DG-07` Scoped Call diagram (requires user-selected start file/function + depth default `2`, max `4`) | Must | ST | `FR6.4` | `TC-M5-I-07`, `F18` |
| [x] | `P1-M5-F08` | `DG-08` ER diagram (strictly from parsed ORM/SQL `schema_*` tables: PK/FK, types, crow's-foot cardinality) | Must | ST | `FE-4`, `LI-7` | `TC-M5-I-08`, `F05/F06` |
| [x] | `P1-M5-F09` | `DG-09` Layered Architecture diagram (Presentation/State/Logic/Data + API/Shared/Unknown bands, red violation edges, folder collapse) | Must | FB | `FR6.4`, `FE-6` | `TC-M5-I-09`, `F01/F02` |
| [x] | `P1-M5-F10` | `DG-10` Circular Dependency diagram (one circular panel per SCC ordered by size; `"no circular dependencies found"` empty state) | Must | ST | `FE-6` | `TC-M5-I-10`, `F01/F03` |
| [x] | `P1-M5-F11` | `DG-11` Server / Client Boundary diagram (Server vs Client zones, crossing edges, red client→DB/server-only highlight) | Must | ST | `FR6.4` | `TC-M5-I-11`, `F02/F18` |
| [x] | `P1-M5-F12` | `DG-12` API & Data-Flow diagram (UI → fetch/action → route/action → logic → DB model; unresolved in separate list) | Must | ST | `FR6.4` | `TC-M5-I-12`, `F05/F18` |
| [x] | `P1-M5-F13` | Availability rules engine returning specific `unavailable` reason codes (never empty/fake diagrams) | Must | FB | `FR6.4 BR`, `LI-7`, `CON-11` | `TC-M5-U-01` |
| [x] | `P1-M5-F14` | Deterministic diagram definition builder (`diagram` v1 JSON contract) | Must | FB | `FR6.4`, `ER-10` | `TC-M5-U-05` |
| [x] | `P1-M5-F15` | Immutable caching in `diagram_definitions` keyed by `(snapshot, compare_snapshot, type, options_hash, generator_version)` | Must | FB | Storage rules | `TC-M5-I-15` |
| [x] | `P1-M5-F16` | Diagram type selector (showing availability) & detail-level switcher without rebuilding underlying graph | Must | FB | `FR6.5` | `TC-M5-E-01` |
| [x] | `P1-M5-F17` | Multi-dimensional filters (folder, layer, feature, edge type, severity, tests off/on, type-only off/on, external off/on) | Must | FB | `FR6.8` | `TC-M5-E-01` |
| [x] | `P1-M5-F18` | Summary-first scaling, `150`-node cap auto-grouping (folder/community), and interactive expand/collapse drill-down | Must | FB | Scaling rules | `TC-M5-U-03`, `F08` |
| [x] | `P1-M5-F19` | Visible truncation & hidden-filter banner (`"showing N items representing M files, grouped by folder"`) | Must | FB | Scaling rules | `TC-M5-U-03`, `F08` |
| [x] | `P1-M5-F20` | Highlighting rules across diagrams (cycles, severity-scaled red violations, hubs `★`, god `G`, faded dashed dead files) | Must | FB | `FE-6` | `TC-M5-U-04` |
| [x] | `P1-M5-F21` | Node colour-mode switcher (`layer` default / `risk` / `role`) & fan-in+fan-out node sizing | Must | FB | `FE-6` | `TC-M5-U-04` |
| [x] | `P1-M5-F22` | Dynamic legend explaining active colours, line styles, markers & banners on screen and in exports | Must | FB | Highlighting rules | `TC-M5-U-04`, `TC-M5-I-13` |
| [x] | `P1-M5-F23` | Canvas zoom, pan & fit-to-screen controls (pointer + keyboard `+`, `-`, `0`, arrows) | Must | FB | `FR6.8`, `UI-8` | `TC-M5-E-01` |
| [x] | `P1-M5-F24` | Node click inspection drawer (reuses `P1-M4-F52`) | Must | FB | `FR6.8` | `TC-M5-E-01` |
| [x] | `P1-M5-F25` | Edge click inspection drawer with violation reason & live `{file, line}` evidence (reuses `P1-M4-F53`) | Must | FB | `FR6.8` | `TC-M5-E-01` |
| [x] | `P1-M5-F26` | Node search by name/path (`/` shortcut) & 1-hop / 2-hop neighbourhood focus | Must | FB | `FR6.8` | `TC-M5-E-01` |
| [x] | `P1-M5-F27` | Directed shortest-path highlight between two selected nodes | Should | ST | Interaction rules | `TC-M5-E-01` |
| [x] | `P1-M5-F28` | Distinct `loading`, `none_found`, `unavailable`, `needs_input`, `incompatible`, and `failed` UI states | Must | FB | Interaction, `UI-12` | `TC-M5-E-01` |
| [x] | `P1-M5-F29` | Primary **SVG** diagram export with embedded legend & snapshot metadata | Must | FB | `FR6.9` | `TC-M5-I-13` |
| [x] | `P1-M5-F30` | High-DPI **PNG** (`2×`, `≤ 4096 px`) diagram export matching active view | Must | FB | `FR6.9` | `TC-M5-I-13` |
| [x] | `P1-M5-F31` | **Mermaid** text export for report embedding (`≤ 300` nodes readability guard) | Must | ST | `FR6.9` | `TC-M5-I-13` |
| [x] | `P1-M5-F32` | **Graphviz DOT** text export with header metadata comments | Must | ST | `FR6.9` | `TC-M5-I-13` |
| [x] | `P1-M5-F33` | Export integrity & security guard (matches filters/level, includes repo/commit/date/legend, owner-only RLS, fail-closed secret/source scanner) | Must | FB | `FR6.9 BR`, `SEC-3` | `TC-M5-I-13/14`, `TC-SEC-02` |
| [x] | `P1-M5-F34` | Before/after two-commit comparison overlay on `DG-01, 02, 03, 08, 09, 10` (green `✚` added, red `✖` removed, orange `✎` modified, faded unchanged; new/resolved violations & cycles) | Must | ST | `FE-5` | `TC-M5-U-06`, `TC-M5-E-02` |
| [x] | `P1-M5-F35` | Comparison side-summary panel (counts of added/removed/changed files & edges; `Δ` violations, cycles, key metrics) | Must | ST | `FE-5` | `TC-M5-U-06`, `TC-M5-E-02` |
| [x] | `P1-M5-F36` | Incompatible-snapshot guard (`extractor_version` / `config_hash` / `schema_version` mismatch blocks diff & offers reanalysis) | Must | ST | Comparison rules | `TC-M5-U-06`, `F22` |
| [x] | `P1-M5-F37` | Comparison commit-pair selection & swap UI (`/compare/[id]`, consuming `P1-M2-F23`) | Must | ST | `FE-5` | `TC-M5-E-02` |
| [x] | `P1-M5-F38` | Fail-closed render error handling (`status = failed` + safe reason; zero partial diagrams cached or displayed) | Must | FB | Error handling | `TC-M5-U-02` |
| [x] | `P1-M5-F39` | Post-generation zero-hallucination evidence verifier (asserts 100% of nodes/edges exist in snapshot) | Must | FB | Principle 1 | `TC-M5-U-02` |
| [x] | `P1-M5-F40` | Deterministic server-side layout coordinates stored in definition (`preset` rendering) | Must | FB | Principle 4 | `TC-M5-U-05` |
| [x] | `P1-M5-F41` | Explicit `≈ Estimated` badge & banner whenever heuristic evidence (`layer_confidence < 0.60`, unresolved APIs, `MIXED_HANDLER`) participates | Must | FB | Must-Not rules, `CON-11` | `TC-M5-I-09/12` |

---

## 4. Functional and technical requirements

- **Specification authority:** [DIAGRAM_SPECIFICATION.md](../DIAGRAM_SPECIFICATION.md) (`PROP-1..4`, `§6.1–6.9`) and `RL-DIAG-01..06`, `RL-CMP-01..07`, `RL-SEC-04` ([RULES_AND_ALGORITHMS.md §5.16–5.18](../RULES_AND_ALGORITHMS.md)).
- **Hard guardrails ("Must Not Do"):** Never draw sequence or runtime-behaviour diagrams; never draw unresolved references as edges; never mutate `graph_*` tables; never emit exports containing tokens or private source code.

---

## 5. Frontend implementation tasks

1. **Diagram Explorer & Comparison UI (`T-M5-06..07`, `T-M5-10`, `T-M5-12`):** Generate `SCR-08` (Diagrams tab) and `SCR-09` (`/compare/[id]`) via Stitch MCP; extend `GraphCanvas` with compound folder/band groups, double-click/Enter group expand/collapse, `DG-07` start-node picker, multi-panel `DG-10` cycle carousel/grid, `DG-12` unresolved table, floating Legend, active truncation notes, 2-hop focus, shortest-path picker, export dropdown, and full keyboard accessibility.

---

## 6. Backend, Graph Service and Supabase tasks

1. **Framework, verifier & Graphviz renderer (`T-M5-01..02`, `T-M5-04`):** Implement `availability.py`, `scale.py` (150-node grouping & aggregation), `verify.py` (strict snapshot-evidence assertion), and `layout.py` / `render.py` (Graphviz 12 `dot`/`circo`/`fdp` → stored `(x, y)` coordinates + SVG/PNG/Mermaid/DOT + fail-closed secret/source scanner).
2. **12 Diagram Builders & Comparison Overlay (`T-M5-03`, `T-M5-09`, `T-M5-10`):** Implement Wave-1 builders (`DG-01, 02, 04, 05, 09`), Wave-2 builders (`DG-03, 06, 07, 08, 10, 11, 12`), and the comparison overlay transformer (`RL-CMP`).
3. **Persistence, cache & RLS passthrough (`T-M5-05`, `T-M5-08`):** Apply `diagram_definitions` and `diagram_exports` migration + immutability triggers; implement `/api/diagrams` and `/api/diagrams/[id]/export` forwarding the verified user JWT so `graph-service` reads strictly under Supabase RLS.

---

## 7. Dependencies and handover

- **Upstream prerequisites:** Gate `G4` complete **AND** Gate `G5-approval` (`T-M5-00`) approved; `schema_*` tables from Module 3 (`M3-F15`) for `DG-08`; `commit_comparisons` from Module 2 (`M2-F23`) and `graph_diffs` from Module 4 (`M4-F50`) for comparison mode.
- **Feeds Phase 2 modules:** Cached `diagram_definitions` and SVG/PNG/Mermaid exporters (`HO-06`) embed directly into **Module 12** PDF/HTML analysis reports and executive dashboards, and comparison views extend into **Module 9**.

---

## 8. Progress, review gate G5 and change log

- **Pre-coding proposal approval (`G5-approval`):** **`Approved (2026-12-09)`**
- **Implemented features:** **`41 / 41`** (`P1-M5-F01` through `P1-M5-F41`)
- **Pending tasks:** None (Phase 1 Modules 1–5 complete!)
- **Gate `G5` exit criteria:** `[x]` `G5-approval` recorded · `[x]` All 41 checkboxes implemented & verified · `[x]` `eslint` 0 errors/warnings · `[x]` `tsc --noEmit` 0 errors · `[x]` `module5.test.ts` passing (all 12 types, 150-node scaling, zero-hallucination evidence verifier, 3-run SVG & `definition_hash` determinism, SVG/PNG/Mermaid/DOT + secret-scanner `EXPORT_BLOCKED`, comparison overlay & incompatibility guard) · `[x]` Live DB `diagram_definitions` cache, `diagram_exports` audit, RLS isolation, immutability & cascade delete verified (`test-module5-db.mjs`) · `[x]` `next build` green · `[x]` `IMPLEMENTATION_PROGRESS.md` & `TECHNICAL_DECISIONS.md` updated.
- **Technical decisions / issues during Module 5:** Implemented deterministic server-side layout algorithms (`tree`, `hierarchical`, `layered_bands`, `two_zones`, `flow_lr`, `circular`) and pure-vector SVG/Mermaid/DOT serializers directly in Next.js server modules (`TD-07` refinement) with fail-closed `assertExportSafe()` secret scanning so screen (`preset` Cytoscape.js) and all 4 export formats match identically with zero native Graphviz binary runtime failures.
