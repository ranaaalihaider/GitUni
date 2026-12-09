# 6. Diagram Specification (Module 5)

**Contents:** [6.0 Pre-coding proposal (approval gate)](#60-pre-coding-proposal-approval-gate) · [6.1 Common rules](#61-common-rules) · [6.2 The 12 diagram types](#62-the-12-diagram-types) · [6.3 Scaling & readability](#63-scaling-and-readability-rules) · [6.4 Interaction](#64-interaction-requirements) · [6.5 Export](#65-export-requirements) · [6.6 Comparison mode](#66-comparison-mode) · [6.7 Highlighting & legend](#67-highlighting-and-legend) · [6.8 States & errors](#68-states-and-errors) · [6.9 Storage & cache](#69-storage-and-cache)

> **Module 5 coding is blocked until PROP-1…PROP-4 below are approved by the team/supervisor** (Module 5 brief: "Show these first and wait for approval before implementing"). Approval status is tracked in [IMPLEMENTATION_PROGRESS.md](IMPLEMENTATION_PROGRESS.md) (`G5-approval`). Everything else in Phase 1 may proceed meanwhile.

## 6.0 Pre-coding proposal (approval gate)

### PROP-1 — Diagram types and availability rules

| ID | `diagram_type` | Source | Availability rule | Unavailable code → reason |
|---|---|---|---|---|
| DG-01 | `folder_structure` | `graph_folders`, node layers | Always | — |
| DG-02 | `dependency` | runtime imports, reexports, dynamic imports (type-only optional) | Always (empty-result message if no internal dependency edges) | — |
| DG-03 | `component_module` | dependency edges grouped by feature folder or community | ≥ 2 modules **and** ≥ 1 inter-module edge | `NO_MODULE_STRUCTURE` → "fewer than 2 modules / no dependencies between modules" |
| DG-04 | `component_composition` | `renders`, `uses_hook`, `route_wraps` | ≥ 1 `renders` edge | `NO_COMPONENT_COMPOSITION` → "no JSX render relationships between files" |
| DG-05 | `route_structure` | route files + `route_wraps` | ≥ 1 `page` or `route_handler` node from `app/`/`pages/` | `NO_ROUTER_STRUCTURE` → "no app/ or pages/ directory" |
| DG-06 | `class` | class/interface nodes, `extends`/`implements` | ≥ 1 connected component of **≥ 3** classes/interfaces linked by extends/implements (suggested minimum) | `FEWER_THAN_3_RELATED_CLASSES` → "fewer than 3 related classes or interfaces: code is mostly functional/component-based" |
| DG-07 | `call` | `calls` edges (function-level meta) | ≥ 1 `calls` edge **and** user supplies start file/function (+ depth) | no edges → `NO_CALL_EDGES`; no selection → `status=needs_input` |
| DG-08 | `er` | `schema_entities/fields/relations` only | ≥ 1 parsed entity | `NO_SCHEMA_EVIDENCE` → "no database schema found"; or `SCHEMA_UNPARSABLE` → "schema files found but could not be parsed" |
| DG-09 | `layered_architecture` | layers + violation edges | ≥ 1 analyzable file with a non-`unknown` layer | `LAYERS_UNASSIGNED` → "no file could be assigned to a layer" |
| DG-10 | `circular_dependency` | `graph_cycles` | Always; zero cycles ⇒ `available` with `result=none_found` ("no circular dependencies found") | — |
| DG-11 | `server_client_boundary` | directives, `execution_zone`, crossing edges | ≥ 1 file with zone `client` or `server` | `NO_SERVER_CLIENT_EVIDENCE` → "no 'use client'/'use server' directives or app-router files" |
| DG-12 | `api_data_flow` | `api_call`, `server_action_call`, `db_access` (+ unresolved list) | ≥ 1 resolved edge of those types | `NO_FLOW_EDGES` → "no resolved API calls, server actions or database access"; the unresolved list is still shown if non-empty |

Comparison overlay applies to DG-01, 02, 03, 09, 10, and DG-08 when entities differ (see §6.6). Sequence/runtime diagrams are **not** offered (static analysis cannot prove behaviour).

### PROP-2 — Diagram definition data structure
Specified in [DATABASE_SCHEMA.md §9](DATABASE_SCHEMA.md): `metadata` (repo, commit, snapshot, hash, versions, options, estimated), `view`, `nodes`, `edges`, `groups`, `panels`, `unresolved`, `notes`, `legend`, `stats`, `summary`, plus status/unavailable/failure.

### PROP-3 — Layout strategy per diagram type
All layouts are computed **server-side by Graphviz 12** on sorted input with fixed seed; positions are stored in the definition; the browser uses Cytoscape `preset` layout (so the same input always draws the same picture, SVG/PNG exports match the screen).

| Diagram | Layout style | Graphviz engine / settings |
|---|---|---|
| DG-01, DG-05, DG-04 | **Tree** | `dot`, `rankdir=LR` (folders/routes) / `TB` (composition); children sorted by name; folders before files |
| DG-02 | Hierarchical (≤ 150 nodes) / force-directed for dense graphs | `dot` default; `fdp` with `start=42`, `K` scaled, `overlap=prism` when edge density > 0.15 |
| DG-03 | Hierarchical | `dot`, `rankdir=LR`, one box per module |
| DG-06 | Hierarchical class diagram | `dot` with record-style nodes, inheritance upward |
| DG-07 | Hierarchical, depth = rank | `dot`, `rankdir=LR` |
| DG-08 | Hierarchical ER | `dot`, `rankdir=LR`, record nodes with field rows |
| DG-09 | **Layered bands** | `dot` with one `cluster` per band in fixed order: Presentation → State → Logic → Data, API beside Logic (right side of State–Logic), Shared as a side band, Unknown in a separate band at bottom; `rank=same` within a band |
| DG-10 | Circular | `circo` per cycle panel (cycle path as outer ring) |
| DG-11 | Two zones | `dot` with two clusters (server left, client right), shared files in a middle neutral cluster |
| DG-12 | Flow, left-to-right | `dot`, `rankdir=LR`, ranks: UI → request edge → route/action → logic → model |

### PROP-4 — Filter and grouping rules
| ID | Rule |
|---|---|
| FG-01 | Filters (all diagrams where relevant): folder (path prefix, multi), layer (multi), feature (multi), edge type (multi), severity (min level), tests on/off (default **off**), type-only edges on/off (default **off**; when on drawn **dashed**), external packages on/off (default **off**). |
| FG-02 | Default detail level = **folder** (module for DG-03); `file` level only on request or when the filtered node count ≤ 150. |
| FG-03 | Node cap 150 (config `diagram.node_cap`). Above the cap: group by folder at depth *d* where *d* is the smallest depth giving ≤ 150 visible nodes (groups + ungrouped files); if still > 150 at depth 1, group by community (Louvain, seed 42). |
| FG-04 | Groups are expandable: expanding replaces the group by its members (capped again), edges re-aggregated; expand state is client-side and can be re-requested from the server as `expanded_groups` option (part of `options_hash`). |
| FG-05 | Aggregated edges between groups carry `weight = Σ underlying weights` and `count = number of underlying file edges`; violation severity of an aggregate = max of underlying; `is_violation` if any underlying violates. |
| FG-06 | Order: nodes by id; edges by (source, target, kind). |
| FG-07 | A visible note is always shown when data is hidden or grouped: "showing N of M files, grouped by folder", "type-only edges hidden", "tests hidden", "filters active: …". Never silently drop data. |
| FG-08 | Filters and detail changes call the generator with new options (cache by options hash); they never alter stored graph data. |

## 6.1 Common rules

| ID | Rule |
|---|---|
| DR-D1 | **Evidence only**: every node/edge traces to snapshot rows (or schema rows for DG-08); no inferred or "tidied" relationships; unresolved items only as lists. |
| DR-D2 | **Views**: generating a diagram never updates graph tables. |
| DR-D3 | **Deterministic**: same snapshot + options + generator version ⇒ byte-identical definition (`definition_hash`). |
| DR-D4 | **Metadata**: repository full name, commit SHA (short + full), branch, snapshot id, generated-at, extractor/generator versions on screen and in exports. |
| DR-D5 | **Readability over completeness**: summary default; cap 150; legend always. |
| DR-D6 | **Estimated label** wherever evidence is heuristic (RL-DIAG-06). |
| DR-D7 | **Too-small repos**: banner "too small for reliable assessment" on every diagram of such snapshots. |

## 6.2 The 12 diagram types

Format per diagram: purpose · data source · availability · shown · layout · highlighting · filters · empty/unavailable. Colour/line vocabulary is in §6.7.

### DG-01 Folder structure (`P1-M5-F01`)
- **Purpose:** show how the repository is organised and where risky files live.
- **Source:** `graph_folders` + file nodes (counts, layer, risk).
- **Availability:** always.
- **Shown:** folder tree; each folder labelled with direct and total file counts; at file detail, files as leaves; optional file colouring by layer/risk; risky-file marker (red dot) = file with critical/high violation, in cycle, or god module; dead files faded/dashed.
- **Layout:** tree (LR). **Highlighting:** hubs/god/dead/cycle markers per §6.7. **Filters:** folder, layer, tests, risk-only.
- **Empty/unavailable:** never unavailable; empty snapshot cannot exist (a completed snapshot has ≥ 1 file).

### DG-02 Dependency (`P1-M5-F02`)
- **Purpose:** show who imports whom.
- **Source:** `imports_runtime`, `reexports`, `imports_dynamic` (dynamic drawn dotted-blue); optional `imports_type` (dashed grey).
- **Shown:** nodes = folders (default) or files; directed edges; **thickness = log-scaled weight** (1 → 1 px … ≥ 20 → 6 px); node size ∝ fan-in+fan-out; top-N hub badge.
- **Layout:** hierarchical/force (PROP-3). **Highlighting:** cycles (red outline + dashed-red path), violations (red by severity), hubs, god, dead. **Filters:** all FG-01.
- **Empty:** "No internal dependencies were detected" (status available, `result=none_found`).

### DG-03 Component / module (`P1-M5-F03`)
- **Purpose:** architecture at module level.
- **Source:** dependency edges grouped by *feature folder* (default) or *detected community* (`group_by=community`).
- **Shown:** one box per module with file count; arrows only between modules labelled with number of underlying file dependencies; the module's **public entry** (feature `index.*`/barrel) listed inside the box if it exists; modules with cross-feature violations (`FEATURE_INTERNALS`) get a red border and the arrow gets violation styling.
- **Layout:** hierarchical LR. **Filters:** layer, edge type, severity, tests. **Unavailable:** `NO_MODULE_STRUCTURE`.

### DG-04 Component composition (`P1-M5-F04`)
- **Purpose:** which component renders which.
- **Source:** `renders`, `uses_hook`, `route_wraps`.
- **Shown:** tree rooted at layouts and pages (`route_wraps` first, then `renders` downward); hooks as small satellite nodes under their consumer; **server components vs client components** marked (server = solid outline, client = filled with "C" badge); repeated components shown once with "see above" stubs *referencing the same node id* (no new nodes); depth default 5, adjustable up to 10.
- **Layout:** tree TB. **Highlighting:** client components importing server-only code flagged. **Filters:** folder, zone, hooks on/off, depth.
- **Unavailable:** `NO_COMPONENT_COMPOSITION`.

### DG-05 Route / page structure (`P1-M5-F05`)
- **Purpose:** the Next.js routing map.
- **Source:** app/pages route files and `route_wraps` edges.
- **Shown:** URL tree; **layouts wrapping pages**; dynamic segments `[id]`, catch-all `[...slug]`, optional `[[...slug]]`; **route groups** `(group)` as dashed containers without a URL segment; parallel `@slot` and intercepting `(.)` segments as annotated nodes; `loading`, `error`, `global-error`, `not-found`, `template`, `default` attached to their segment; **API routes** (with exported HTTP methods) under their own `/api` branch; **middleware/proxy** as a banner node with its matcher literal (if literal); app vs pages router distinguished by a badge (both may appear).
- **Layout:** tree LR. **Filters:** router type, API on/off, folder. **Unavailable:** `NO_ROUTER_STRUCTURE`.

### DG-06 Class diagram (`P1-M5-F06`)
- **Source:** `code_symbols` (classes, interfaces, members) + `extends/implements` edges.
- **Shown:** UML-style boxes with name, `<<interface>>`/`<<abstract>>` stereotype, key members (up to 8 public members; "+N more"), inheritance (hollow triangle) and realization (dashed with hollow triangle). Only connected groups of ≥ 3 are drawn; unrelated singletons are listed in a side list ("not shown: unrelated classes").
- **Layout:** hierarchical TB. **Unavailable:** `FEWER_THAN_3_RELATED_CLASSES`.

### DG-07 Call diagram (`P1-M5-F07`)
- **Source:** `calls` edges with caller/callee symbol names (`meta`).
- **Rules:** **must be scoped** — user selects a start file or function and depth (default 2, max 4) and direction (outgoing default, incoming optional). Never draws the full call graph; at depth expansion cap 150 nodes (grouped per file beyond). Without a selection the API returns `needs_input` with a file picker prompt.
- **Shown:** nodes = functions (or files when function unknown), edges = calls with count; unresolved calls are **not** edges (listed count in a note).
- **Layout:** hierarchical LR. **Unavailable:** `NO_CALL_EDGES`.

### DG-08 ER diagram (`P1-M5-F08`)
- **Source:** `schema_*` tables **only** (ORM schema files, migrations, TypeORM/Sequelize/Mongoose models); *not* the code graph.
- **Shown:** entities with fields (name, type), PK marker, FK marker, nullable/unique badges; relations with cardinality (`1:1`, `1:N`, `N:M`) using crow's-foot notation; join tables are shown as entities exactly as defined (no tidying); Prisma implicit many-to-many drawn as `N:M` with note "implicit". ORM source label per entity (file path).
- **Layout:** hierarchical LR. **Comparison:** applies when entity sets differ. **Unavailable:** `NO_SCHEMA_EVIDENCE` / `SCHEMA_UNPARSABLE`.

### DG-09 Layered architecture — most important (`P1-M5-F09`)
- **Source:** `layer`, `layer_confidence`, violation edges.
- **Shown:** horizontal bands **Presentation, State, Logic, Data** (top to bottom); **API** band placed logically between Presentation/State and Logic on the side (route handlers/server actions sit "beside" Logic because they call logic and data); **Shared** as a vertical side band spanning all; **Unknown** in a separate bottom band (dashed). Files grouped inside their band by folder. Normal edges neutral grey; **violation edges red**, width and arrowhead by severity; tooltip = violation reason; each band header shows file count and violation count.
- **Collapse:** band → folder groups → files (expand/collapse). **Estimated badge** on nodes with confidence < 0.60.
- **Filters:** layer, folder, severity, edge type, tests. **Unavailable:** `LAYERS_UNASSIGNED`.

### DG-10 Circular dependency (`P1-M5-F10`)
- **Source:** `graph_cycles` (runtime SCCs).
- **Shown:** one **panel per cycle**, ordered by size desc; only files inside the cycle; the cycle path drawn as a thick dashed-red loop; other intra-SCC edges neutral; barrel members badged; toggle "include dynamic imports" shows the secondary list.
- **Layout:** `circo` per panel. **Empty:** "No circular dependencies found" (`result=none_found`). **Comparison:** new cycles (green outline), broken cycles (listed in red, struck-through).

### DG-11 Server/client boundary (`P1-M5-F11`)
- **Source:** `directive`, `execution_zone`, `crosses_server_client` edges.
- **Shown:** two zones (Server / Client) plus a neutral Shared strip; edges crossing zones emphasised (server actions drawn with ⚡ marker; API calls with ⇄ marker); **highlight client files that import database or server-only code** (`server_only_markers`: `server-only`, `next/headers`, `fs`, `node:*`, DB client, `exports_db_client`) in red.
- **Filters:** folder, edge type, only-crossing. **Unavailable:** `NO_SERVER_CLIENT_EVIDENCE`.

### DG-12 API and data flow (`P1-M5-F12`)
- **Source:** `api_call`, `server_action_call`, `db_access` and the layer/edge context between them.
- **Shown:** resolved flows only, left-to-right: **UI component → (fetch/action edge) → API route or server action → logic files → database model**. Flow chains are built strictly from existing edges (route → its outgoing edges to logic → its `db_access` edges). **Unresolved calls** appear in a separate table below ("Unresolved: expression, file:line, reason"), never as edges. Label "estimated" on API matches affected by `rewrites()`.
- **Unavailable:** `NO_FLOW_EDGES`.

## 6.3 Scaling and readability rules

| ID | Rule |
|---|---|
| SC-01 | Default = summary (folder/module level). |
| SC-02 | Cap ≈ 150 rendered nodes (PROP-4 FG-03). |
| SC-03 | Expand/collapse of groups lets the user drill from folder to file. |
| SC-04 | Never silently drop data; notes (FG-07). |
| SC-05 | Stable ordering and consistent layout style per type (PROP-3). |
| SC-06 | Hide external packages and tests by default; offer toggles. |
| SC-07 | Rendering budget: first paint ≤ 2 s for ≤ 150 nodes / 600 edges on the reference laptop; viewer virtualizes labels (hide labels below zoom threshold). |
| SC-08 | Edge bundling: > 600 visible edges ⇒ aggregate to group-level edges with a note. |

## 6.4 Interaction requirements

| ID | Requirement | Feature |
|---|---|---|
| INT-01 | Zoom (wheel/pinch/buttons/`+ −`), pan (drag/arrow keys), fit-to-screen (button/`0`) | M5-F23 |
| INT-02 | Click node ⇒ side panel: path, layer (+confidence, reason), role, zone, key metrics (LOC, CC max, MI, fan-in/out, instability), violations, **incoming and outgoing edges** (clickable) | M4-F52/M5-F24 |
| INT-03 | Click edge ⇒ panel: type, weight, flags, violation reason + severity, **evidence file and line** (with "view snippet" via live fetch) | M4-F53/M5-F25 |
| INT-04 | Search by name/path (debounced, keyboard accessible results list); select ⇒ center and highlight | M5-F26 |
| INT-05 | Focus neighbourhood: 1 or 2 hops, others faded; clear focus control | M5-F26 |
| INT-06 | Path highlight: select two nodes ⇒ shortest directed path (BFS over visible dependency edges); if none, message "no path found" | M5-F27 |
| INT-07 | Switch diagram type and detail level without rebuilding the graph (cache hit or regenerate view only) | M5-F16 |
| INT-08 | Clear loading skeleton, empty result, "unavailable" (with reason), "needs input", "failed" states | M5-F28 |
| INT-09 | Keyboard: Tab through toolbar/legend/list; arrow keys move selection between neighbours; Enter opens inspector; Esc clears focus; every control has an accessible name (USE-5/6) | SH-F07 |
| INT-10 | Colour mode switch: layer (default) / risk / role | M5-F21 |
| INT-11 | Filters panel (FG-01) with active-filter chips and reset | M5-F17 |
| INT-12 | Group expand/collapse via double-click or keyboard (Enter/Space on group) | M5-F18 |

## 6.5 Export requirements

| ID | Requirement |
|---|---|
| EXP-01 | **SVG (primary)** rendered by Graphviz from the stored definition; **PNG** from the same SVG (rasterised at 2× width ≤ 4096 px); **Mermaid** (`flowchart`, `classDiagram`, `erDiagram` where the type maps; folder/route trees as `flowchart`) and **DOT** as text. |
| EXP-02 | Export always matches the *selected snapshot, filters, detail level, expanded groups and colour mode* (it is generated from the definition for exactly those options). |
| EXP-03 | Every export contains the **legend**, repository name, commit SHA, branch, snapshot id, generation date/time (UTC), "GitUni <generator_version>", and the "estimated"/"too small" banners when applicable. For text formats these appear as header comments. |
| EXP-04 | Exports contain no access tokens, secrets or source code (only paths, names, metrics) — secret/source scan fails closed (RL-SEC-04). |
| EXP-05 | Export endpoint authorizes the requester as owner of the snapshot (RLS-scoped read); private repository diagrams are never accessible to others (SEC-1). |
| EXP-06 | Mermaid exports above 300 nodes are refused with a message to reduce detail (Mermaid readability), SVG/PNG/DOT unaffected. |
| EXP-07 | File names: `{repo}-{type}-{shortsha}-{YYYYMMDD}.{ext}` (sanitised). |
| EXP-08 | `diagram_exports` row logged (format, user, size). |

## 6.6 Comparison mode

Applies to DG-01, 02, 03, 09, 10 (+08). Rules in RL-CMP. UI requirements:

| ID | Requirement |
|---|---|
| CMP-01 | Select **two snapshots of the same repository** (from analyzed commits or via M2-F23 commit pair). Base = older, head = newer (user can swap). |
| CMP-02 | Colours: **added = green, removed = red, modified = orange, unchanged = neutral/faded**; each status also has a non-colour cue (✚ / ✖ / ✎ badge) for accessibility. |
| CMP-03 | Marks: **new violations** (red edge + "NEW" tag), **resolved violations** (green strike-through edge), **new cycles** (green-outlined panel), **broken cycles** (red-struck panel). |
| CMP-04 | Side summary: files added/removed/changed, edges added/removed/changed, Δ violation count and weighted score, Δ cycle count/largest cycle, Δ avg CC, avg MI, duplication, files > 300 LOC, god-module count, unknown-layer ratio. |
| CMP-05 | Incompatible snapshots (RL-CMP-01) ⇒ explicit message with reason and the re-analysis action; **no diff drawn**. |
| CMP-06 | Removed nodes/edges are drawn from the **base** snapshot rows; added from **head**; the definition's `metadata.comparison` lists both snapshot ids. |

## 6.7 Highlighting and legend

| Element | Rule |
|---|---|
| Cycles | Red outline on every node in a cycle; cycle-path edges thick dashed red |
| Layer violations | Red edges; width/arrow by severity (critical 5 px double-arrow marker, high 4 px, medium 3 px, low 2 px); tooltip = reason |
| Hubs | Node size ∝ fan-in+fan-out (min 18 px, max 56 px); badge "★" on top N |
| God files | "G" marker + double border |
| Dead files | Opacity 0.45, dashed outline |
| Type-only edges | Dashed grey (when shown) |
| Dynamic imports | Dotted blue |
| Estimated | "≈" badge |

Default colour palette (tokens in `diagram-options.yaml`): Presentation `#0969DA`, State `#8250DF`, Logic `#1A7F37`, Data `#9A6700`, API `#0E7490`, Shared `#6E7781`, Unknown `#AFB8C1` (dashed). Violation red `#CF222E` (critical `#82071E`). Comparison: added `#1A7F37`, removed `#CF222E`, modified `#D97706`, unchanged `#8C959F` at 35 % opacity. Risk mode: low `#1A7F37`, medium `#D97706`, high `#CF222E`. Role mode: one categorical palette of 12 colours (colour-blind safe).

**Legend** (always rendered, also in exports) lists: colours for the active colour mode; line styles (normal, type-only, dynamic, violation severities, cycle path); markers (hub, god, dead, estimated, server/client badges, diff badges); and the note texts currently active.

## 6.8 States and errors

| State | When | UI |
|---|---|---|
| `loading` | generation or fetch in progress | skeleton + progress text |
| `available` (`has_content`) | diagram ready | canvas |
| `available` (`none_found`) | e.g. no cycles | friendly empty card with explanation |
| `unavailable` | availability rule fails | card with specific reason code/message (§PROP-1), no canvas |
| `needs_input` | DG-07 without start selection | picker prompt |
| `failed` | generator/layout/render/verification error | red card with safe reason and "Retry"; **nothing cached**, no partial drawing |
| `incompatible` (comparison) | RL-CMP-01 | explanation + re-analyze action |

## 6.9 Storage and cache

| ID | Rule |
|---|---|
| ST-01 | Store only **definitions** in `diagram_definitions` (type, options, snapshot ids, generated structure, hash) — not graph data. |
| ST-02 | Cache key = (graph snapshot id, compare snapshot id, diagram type, `options_hash`, `generator_version`); a hit returns the stored definition. |
| ST-03 | A new snapshot never reuses another snapshot's diagrams (invalidation by construction); a new `generator_version` creates new rows, old rows stay. |
| ST-04 | Completed diagram rows are never updated; `failed` results are not stored (only logged). |
| ST-05 | Retention: definitions of a snapshot are removed only when the repository data is deleted by its owner. |
