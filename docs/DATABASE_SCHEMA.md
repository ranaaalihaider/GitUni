# 4. Data Specification

**Contents:** [1 Conventions](#1-conventions) · [2 Identity & profile](#2-identity-and-profile-tables) · [3 GitHub & repositories](#3-github-and-repository-tables) · [4 Analysis](#4-analysis-tables) · [5 Graph](#5-graph-tables) · [6 RLS](#6-row-level-security-summary) · [7 Graph node/edge schema](#7-graph-node-and-edge-schema) · [8 Layers & violations](#8-layer-taxonomy-violation-matrix-severity) · [9 Diagram definitions](#9-diagram-definition-structure) · [10 Node features](#10-node-features-for-the-gnn) · [11 Repo vector & findings](#11-repo-level-vector-and-findings-schema) · [12 Storage & versioning](#12-storage-and-versioning-rules) · [13 ERD](#13-entity-relationship-overview) · [14 Platform administration (M13)](#14-platform-administration-schema-module-13)

Tables below are specifications; exact DDL is written in `supabase/migrations/` during T-M0/T-M1…T-M5 and mirrored back here (IMPLEMENTATION_PROGRESS tracks "schema synced").

## 1. Conventions

- Schema `public`; primary keys `uuid default gen_random_uuid()` unless noted; every table has `created_at timestamptz default now()`.
- Enums are Postgres enums or `text` + `CHECK` (decision per table). Time is UTC.
- Snapshot child tables always carry `snapshot_id` and are **insert-only** (immutability triggers, §12).
- Secrets live only in `github_connections.access_token_enc` (server-only column privileges) — see SECURITY_AND_PRIVACY §7.4.
- `auth.users`, `auth.sessions`, `auth.identities` are Supabase-managed (sessions requirement is satisfied by `auth.sessions`; app-level events go to `auth_events`).

## 2. Identity and profile tables

### `profiles` (1:1 with `auth.users`)
| Column | Type | Rules |
|---|---|---|
| `id` | uuid PK | FK `auth.users(id)` on delete cascade |
| `username` | citext unique | 3–30 chars `^[a-z0-9_-]+$`; reserved list blocked; set during onboarding |
| `display_name` | text | 1–80 chars |
| `bio` | text | ≤ 500 chars |
| `headline` / `location` / `website_url` | text | professional details; length caps; URL must be `https` |
| `skills` | text[] | self-declared, ≤ 30 items, each ≤ 40 chars (UI label "self-declared") |
| `category` | enum `profile_category` (`student`,`developer`,`recruiter`) | nullable until onboarding completes; immutable once set (trigger) |
| `onboarding_completed` | boolean default false | `CHECK (NOT onboarding_completed OR (category IS NOT NULL AND username IS NOT NULL))` |
| `university_id` | uuid FK `universities` | allowed only if `category='student'` (`CHECK`) |
| `affiliation_verified` | boolean default false | always false in Phase 1 (CON-15); `CHECK (NOT affiliation_verified)` |
| `profile_visibility` | enum (`private`,`public`) default `private` | |
| `share_university` / `share_github` / `share_skills` | boolean default false | field-level public toggles |
| `leaderboard_opt_in` | boolean default false | `CHECK (NOT leaderboard_opt_in OR category IN ('student','developer'))` (Recruiter exclusion, ER-24) |
| `account_status` | enum (`active`,`disabled`) default `active` | writable by service role only |
| `avatar_url` | text | from GitHub only |

Trigger `handle_new_user` (security definer) on `auth.users` insert: creates the `profiles` row. It **never** reads role/admin data from `raw_user_meta_data`; it reads only `category`, validated against the enum (invalid → null).

### `universities`
`id`, `name` (unique, citext), `country`, `is_user_submitted boolean`, `verified boolean default false`. Seeded list + user-submitted "Other" entries.

### `user_roles`
`user_id` FK, `role` enum (`system_admin`), PK (`user_id`,`role`). **No client privileges at all**; written only via service role/SQL (`scripts/grant-admin.mjs`, Module 13). Helper `is_admin()` is `security definer` and gates every `admin_*` RPC (Module 13); every insert/delete is audited by trigger.

### `auth_events`
`id`, `user_id` nullable, `event` (`signup`,`signin_ok`,`signin_fail`,`oauth_denied`,`reset_requested`,`reset_completed`,`signout`,`github_connected`,`github_disconnected`,`github_revoked`), `ip_hash` (salted SHA-256), `user_agent_family`, `meta jsonb` (never tokens/passwords/emails of others). Owner may `select` own rows; inserts via server only.

## 3. GitHub and repository tables

### `github_connections`
| Column | Type | Rules |
|---|---|---|
| `id` | uuid PK | |
| `user_id` | uuid FK profiles | **unique** (one active connection per user) |
| `github_user_id` | bigint | **unique** across all users (a GitHub account links to one GitUni account) |
| `github_login`, `github_avatar_url` | text | |
| `scopes` | text[] | e.g. `{read:user}` or `{read:user,repo}` |
| `private_access_granted` | boolean | true only after explicit upgrade step |
| `access_token_enc` | bytea | AES-256-GCM ciphertext; **column privileges revoked from `anon`/`authenticated`** |
| `token_iv`, `token_auth_tag`, `token_key_version` | bytea, bytea, int | |
| `status` | enum (`active`,`revoked`,`disconnected`,`error`) | |
| `connected_at`, `last_validated_at`, `disconnected_at` | timestamptz | |

View `github_connections_public` (id, login, avatar, scopes, private_access_granted, status, connected_at) is the only client-readable surface.

### `repositories`
| Column | Type | Rules |
|---|---|---|
| `owner_user_id` | uuid FK | RLS owner |
| `github_repo_id` | bigint | **unique** with `owner_user_id` |
| `full_name`, `owner_login`, `name`, `html_url` | text | normalized |
| `is_private`, `is_fork`, `is_archived` | boolean | `is_private` propagates to all snapshots (SEC-5 readiness) |
| `default_branch`, `description`, `primary_language`, `size_kb` | | |
| `validation_status` | enum (`pending`,`accepted`,`rejected`) | |
| `validation_code`, `validation_message` | text | safe message; codes in SYSTEM_DESIGN §3.5 |
| `validation_details` | jsonb | package/ts/router evidence (no source) |
| `archived_at` | timestamptz | soft-hide (M2-F22) |
| `last_commit_sha` | text | latest analyzed |

### `repository_commits` (cache, optional rows)
`repository_id`, `sha`, `branch_hint`, `message_first_line` (≤ 200 chars), `author_name`, `authored_at`, `parents text[]`; unique (`repository_id`,`sha`). Used by M2-F11/F23.

### `commit_comparisons`
`id`, `user_id`, `repository_id`, `base_commit_sha`, `head_commit_sha`, `base_snapshot_id`, `head_snapshot_id` (nullable until analyses complete), `status` (`waiting_for_analysis`,`ready`,`incompatible`,`failed`), `reason`. `CHECK (base_commit_sha <> head_commit_sha)`; unique (`repository_id`,`base_commit_sha`,`head_commit_sha`,`user_id`).

## 4. Analysis tables

### `analysis_configs`
`id`, `name`, `version` (semver), `config jsonb` (thresholds, layer mapping, violation matrix, role rules, options), `config_hash` (sha256 of canonical JSON), unique (`config_hash`). Snapshots point to the config actually used (reproducibility).

### `analysis_jobs`
| Column | Type | Rules |
|---|---|---|
| `repository_id`, `user_id` | FKs | |
| `commit_sha`, `branch` | text | sha is 40 hex; fixed at creation |
| `status` | enum (`pending`,`processing`,`completed`,`failed`) | |
| `stage` | text | per SYSTEM_DESIGN §3.5 |
| `progress` | smallint 0–100 | |
| `trigger` | enum (`initial`,`reanalysis`,`comparison`,`retry`) | |
| `parent_job_id` | uuid | retry/reanalysis lineage |
| `attempt` | smallint default 1 | max 3 |
| `failure_code`, `failure_message` | text | message is user-safe |
| `analysis_job_diagnostics` (table) | 1:1 `job_id PK`, `diagnostic jsonb` | sanitized internal detail; **zero client privileges** (`REVOKE ALL`) so Realtime on `analysis_jobs` never broadcasts diagnostics |
| `is_retriable` | boolean | |
| `worker_id`, `heartbeat_at` | | |
| `queued_at`, `started_at`, `finished_at` | timestamptz | |
| `stage_timings` | jsonb | ms per stage (PER-3/PER-4) |
| `options` | jsonb | e.g. include_tests, config id |
| `extractor_version` | text | |

Unique partial index: one non-terminal job per (`repository_id`,`commit_sha`) (M2-F29). `CHECK (status<>'failed' OR failure_code IS NOT NULL)`.

### `analysis_job_events`
`job_id`, `ts`, `stage`, `level` (`info`,`warn`,`error`), `code`, `message` (sanitized), `data jsonb` (e.g. skipped file path + reason; never source). Owner may read `warn`+`info` of own jobs.

### `analysis_snapshots` (one per completed job)
| Column | Notes |
|---|---|
| `id`, `job_id` (unique FK), `repository_id`, `user_id` | |
| `commit_sha`, `branch`, `commit_message_first_line`, `commit_authored_at` | traceability (FR5.9, FR6.2) |
| `is_private` | copied from repo at analysis time |
| `extractor_version`, `config_id`, `config_hash` | compatibility checks (M5-F36) |
| `file_count`, `analyzed_file_count`, `skipped_file_count`, `parse_failure_count` | |
| `too_small` boolean | < 15 files |
| `repo_metrics jsonb` | M3 repository summary |
| `workspace_info jsonb` | packages, routers detected, tsconfig list |
| `completed_at` | |

### `file_metrics` (HO-02)
`snapshot_id`, `path` (PK pair), `folder`, `ext`, `workspace_package`, flags (`is_test`,`is_config`,`is_barrel`,`is_entry_point`,`is_generated_candidate`), `directive`, `role`, `content_hash` (sha256 of file bytes; used for diff, not source), metrics columns (loc, sloc, comment_lines, blank_lines, function_count, class_count, component_count, export_count, import_count, cc_avg/max/sum, cognitive_avg/max, max_nesting, longest_function_loc, max_params, max_statements, max_nested_callbacks, halstead_n1/n2/N1/N2/volume/difficulty/effort, maintainability_index, comment_ratio, duplication_ratio, any_count, ts_ignore_count, ts_expect_error_count, non_null_count, hooks_used text[], props_count_max, lcom4_max nullable, wmc_max nullable), `has_matching_test`, `parse_status` (`ok`,`skipped`) .

### `code_symbols`
`snapshot_id`, `path`, `kind` (`function`,`method`,`component`,`hook`,`class`,`interface`,`type`,`enum`), `name`, `start_line`, `end_line`, `start_col`, `exported`, `loc`, `cc`, `cognitive`, `params`, `statements`, `max_nesting`, `parent_symbol` (for methods), `extends_name`, `implements_names text[]`, `members jsonb` (name, kind, visibility; for class diagram).

### `schema_entities`, `schema_fields`, `schema_relations` (ER evidence)
- `schema_entities`: `snapshot_id`, `id`, `orm` (`prisma`,`drizzle`,`sql`,`typeorm`,`sequelize`,`mongoose`), `name`, `kind` (`model`,`table`,`collection`), `source_path`, `start_line`.
- `schema_fields`: `entity_id`, `name`, `data_type`, `is_pk`, `is_nullable`, `is_unique`, `is_list`, `default_expr`, `line`.
- `schema_relations`: `from_entity`, `to_entity`, `from_fields text[]`, `to_fields text[]`, `cardinality` (`1:1`,`1:N`,`N:1`,`N:M`), `kind` (`foreign_key`,`orm_relation`,`implicit_m2m`), `source_path`, `line`.

### `findings` (M3 smells + M4 graph findings; HO-04)
| Column | Notes |
|---|---|
| `snapshot_id`, `id` | |
| `source_module` | `3` or `4` |
| `rule_id` | stable, e.g. `SM-CC-HIGH`, `AR-CYCLE` (catalogue in RULES §5.9 for M3 and §5.15 for M4) |
| `category` | `complexity`,`size`,`dependency`,`typescript`,`duplication`,`architecture`,`layering`,`maintainability`,`dead_code` |
| `severity` | `info`,`low`,`medium`,`high`,`critical` |
| `title`, `message` | |
| `path`, `line_start`, `line_end` | primary location |
| `evidence jsonb` | files, edge ids, metric name/value/threshold, threshold source |
| `estimated` | boolean (heuristic rule) |

## 5. Graph tables

### `graph_snapshots` (1:1 with `analysis_snapshots`)
`id`, `analysis_snapshot_id` unique, `schema_version`, `graph_hash` (sha256 of canonical graph), `node_count`, `edge_count`, `unresolved_count`, `repo_vector jsonb` (RV-xx), `normalization_stats jsonb`, `gnn_export_path` (Storage), `gnn_export_sha256`, `depcruise_report jsonb` (agreement stats + mismatches), `analysis_summary jsonb` (cycles list, hubs, god modules, dead files, communities), `layer_summary jsonb`, `created_at`.

### `graph_nodes`
`graph_snapshot_id`, `id` (text: path / `pkg:name` / `db:orm:Model`), `kind` (`file`,`external_package`,`db_model`), `path`, `label`, flags, `directive`, `execution_zone`, `role`, `layer`, `layer_confidence`, `layer_reason`, `layer_conflict_note`, `community_id`, `features_raw jsonb` (NF values), `features_norm jsonb`, `violation_count`, `violation_score`, `in_cycle`, `cycle_ids int[]`, `is_hub`, `is_god`, `is_dead`, `exports_db_client`, `workspace_package`. PK (`graph_snapshot_id`,`id`).

### `graph_edges`
`graph_snapshot_id`, `id` (deterministic hash of key), `source_id`, `target_id`, `type` (enum §7), `weight int`, `is_type_only`, `is_dynamic`, `via_barrel`, `crosses_folder`, `crosses_feature`, `crosses_server_client`, `is_violation`, `violation_type`, `severity`, `violation_reason`, `is_estimated`, `evidence jsonb` (≤ 20 × {file,line}), `meta jsonb` (method, route pattern, model name…). Unique (`graph_snapshot_id`,`source_id`,`target_id`,`type`,`is_type_only`,`is_dynamic`,`via_barrel`).

### `graph_folders` (containment, kept separate)
`graph_snapshot_id`, `path`, `parent_path`, `depth`, `file_count`, `total_file_count`.

### `graph_unresolved`
`graph_snapshot_id`, `id`, `source_id`, `kind` (`dynamic_import_nonliteral`,`api_call_unmatched`,`api_call_ambiguous`,`call_unresolved`,`alias_unresolved`,`require_nonliteral`,`other`), `expression_text` (≤ 120 chars **identifier/URL pattern only, never code blocks**), `reason`, `file`, `line`.

### `graph_cycles`
`graph_snapshot_id`, `cycle_id` (ordered by size desc, then min path), `size`, `node_ids text[]` (sorted), `path text[]` (one representative cycle path), `edge_ids text[]`, `through_barrel boolean`, `includes_dynamic boolean`.

### `graph_diffs`
`id`, `base_graph_snapshot_id`, `head_graph_snapshot_id`, `compatible boolean`, `incompatible_reason`, `diff jsonb` (nodes/edges added/removed/changed, violation and cycle changes, metric deltas), `diff_hash`. Unique (`base`,`head`).

### `diagram_definitions` (see §9)
`id`, `graph_snapshot_id`, `compare_graph_snapshot_id` nullable, `diagram_type`, `options jsonb`, `options_hash`, `generator_version`, `status` (`available`,`unavailable`,`failed`,`needs_input`), `unavailable_code`, `unavailable_reason`, `failure_reason`, `definition jsonb`, `definition_hash`, `estimated boolean`, `created_by`, `created_at`. Unique (`graph_snapshot_id`,`coalesce(compare…)`,`diagram_type`,`options_hash`,`generator_version`).

### `diagram_exports`
`id`, `diagram_id`, `format` (`svg`,`png`,`mermaid`,`dot`), `created_by`, `created_at`, `byte_size`. No file content stored (rendered on demand).

## 6. Row Level Security summary

All tables have RLS **enabled** and forced. Helper functions (`security definer`, `set search_path = ''`): `current_user_active()`, `owns_repository(uuid)`, `owns_snapshot(uuid)`.

| Table | anon | authenticated SELECT | authenticated INSERT/UPDATE/DELETE | service role |
|---|---|---|---|---|
| `profiles` | none | own row | UPDATE own row except `account_status`, `category` (after set), `affiliation_verified`; INSERT only via trigger | all |
| public profile surface (`public_profiles` view) | select | rows with `profile_visibility='public'`, only shared columns | — | — |
| `universities` | none | all | INSERT (user-submitted, `verified=false`) | all |
| `user_roles` | none | none | none | all |
| `auth_events` | none | own | none (server inserts) | all |
| `admin_audit_log` (M13) | none | none (admins read via `admin_list_audit`) | none | insert only via `_admin_audit_write()`; update/delete/truncate blocked |
| `github_connections` | none | none (use `github_connections_public`) | none (server flows only) | all |
| `repositories` | none | `owner_user_id = auth.uid()` | UPDATE own (`archived_at`); INSERT/DELETE through server routes | all |
| `repository_commits`, `commit_comparisons` | none | via `owns_repository` | `commit_comparisons` INSERT via server | all |
| `analysis_jobs` | none | own jobs, **excluding** `failure_diagnostic` (column privilege) | INSERT via server route only (validation + quota) | all |
| `analysis_job_events` | none | own jobs' non-error-diagnostic rows | none | all |
| `analysis_snapshots`, `file_metrics`, `code_symbols`, `findings`, `schema_*`, `graph_*`, `diagram_*` | none | via `owns_snapshot` (**owner only**; A-07) | none from clients; `diagram_definitions` INSERT through diagram API | all |
| `analysis_configs` | none | read active | none | all |
| Storage `graph-exports` | none | owner path prefix `{user_id}/…` read | none | all |

RLS test matrix (pgTAP + API tests): user A vs user B vs anon vs disabled user × every table × select/insert/update/delete = must match the table above (TC-M1-I-*, TC-M2-I-*, SEC-1/2).

## 7. Graph node and edge schema

### Node attributes (definitions, units, allowed values)
| Attribute | Type / unit | Allowed values / notes |
|---|---|---|
| `id` | string | repo-relative POSIX path, NFC-normalized, no leading `./`; external `pkg:<name>`; model `db:<orm>:<Model>` |
| `kind` | enum | `file`, `external_package`, `db_model` |
| `folder` | string | parent folder path (`""` for root) |
| `loc` | int, lines | physical lines |
| `function_count`, `export_count`, `import_count` | int | |
| `is_test`, `is_config`, `is_barrel`, `is_entry_point` | bool | barrel = index file where re-export statements ≥ 50% of top-level statements and ≥ 1 re-export |
| `directive` | enum | `use client`, `use server`, `none` |
| `execution_zone` | enum | `client`, `server`, `shared`, `unknown` |
| `role` | enum | `page`, `layout`, `route_handler`, `server_action`, `middleware`, `component`, `hook`, `service`, `util`, `type_definition`, `config`, `test`, `other` |
| `layer` | enum | `presentation`, `state`, `logic`, `data`, `api`, `shared`, `unknown` |
| `layer_confidence` | float 0–1 | |
| `layer_reason` | string | e.g. `content: imports @prisma/client` |
| `workspace_package` | string | package name or `"."` for root |
| `exports_db_client` | bool | file exports a DB client binding (RL-NODE-07) |
| `server_only_markers` | string[] | e.g. `server-only`, `next/headers`, `fs`, `db-client` (RL-NODE-08) |

### Edge types (dependency edges; containment is separate)
| `type` | # | Meaning (source depends on target) | Typical flags |
|---|---|---|---|
| `imports_runtime` | 1 | static import, `require`, literal re-import | |
| `imports_type` | 2 | type-only (syntax or inferred) | `is_type_only` |
| `imports_dynamic` | 3 | `import()`, `next/dynamic`, `React.lazy` literal | `is_dynamic` |
| `reexports` | 4 | `export … from` resolved to defining file | `via_barrel` |
| `calls` | 5 | function call across files | |
| `renders` | 6 | JSX use of component from another file | |
| `uses_hook` | 7 | call to custom hook from another file | |
| `extends` / `implements` | 8 | class/interface inheritance across files | |
| `api_call` | 9 | `fetch`/axios literal URL → matched `route.ts` | `meta.method`, `meta.route` |
| `server_action_call` | 10 | file calls/binds a `"use server"` function | `crosses_server_client` |
| `context_use` | 11 | provider/consumer → context-defining file | `meta.role = provider|consumer` |
| `db_access` | 12 | file → db model (or `db:client`) | `meta.operation`, `meta.model` |
| `external_use` | 13 | file → `pkg:name` | |
| `route_wraps` | 14 | layout → page / nested segment | |

Barrel handling: besides the effective edge to the defining file (`via_barrel=true`), the factual hop consumer → barrel is stored with `meta.factual_barrel_hop=true` and ignored by metrics/violations/diagrams (RL-EDGE-04).

Edge attributes: `type`, `weight` (int ≥ 1, occurrences after merge), `is_type_only`, `is_dynamic`, `via_barrel`, `crosses_folder`, `crosses_feature`, `crosses_server_client`, `is_violation`, `violation_type`, `severity`, `violation_reason`, `evidence[]`.

Merge key: (`source`,`target`,`type`,`is_type_only`,`is_dynamic`,`via_barrel`). Edge `id` = first 16 hex of sha256 of the merge key. Evidence sorted by (file, line), truncated to 20.

## 8. Layer taxonomy, violation matrix, severity

### Layers
`presentation`, `state`, `logic`, `data`, `api`, `shared`, `unknown`. Allowed direction: presentation → state → logic → data; every layer → shared; `api` → logic, data, shared. Down-skipping (e.g. presentation → logic) is allowed except into `data` (OQ-08).

### Severity levels and weights
| Severity | Weight (for weighted score) |
|---|---|
| critical | 10 |
| high | 5 |
| medium | 2 |
| low | 1 |
| info (not a violation) | 0 |

### Violation matrix (rows = importing layer, columns = imported layer) — editable in `violations.yaml`
`A` allowed · otherwise `type : severity` · **`(P)` = project-defined cell (not in the Module 4 brief)**.

| from \ to | presentation | state | logic | data | api (by import) | shared | unknown |
|---|---|---|---|---|---|---|---|
| **presentation** | A | A | A | `PRES_TO_DATA : high` | `IMPORT_API_MODULE : medium` (P) | A | – |
| **state** | `UPWARD : medium` (P) | A | A | `SKIP_TO_DATA : medium` (P) | `IMPORT_API_MODULE : low` (P) | A | – |
| **logic** | `LOGIC_TO_PRES : high` | `UPWARD : medium` (P) | A | A | `IMPORT_API_MODULE : medium` (P) | A | – |
| **data** | `DATA_TO_PRES : critical` | `UPWARD : high` (P) | `UPWARD : medium` (P) | A | `IMPORT_API_MODULE : high` (P) | A | – |
| **api** | `UPWARD : medium` (P) | `UPWARD : medium` (P) | A | A | A | A | – |
| **shared** | `SHARED_UP : low` | `SHARED_UP : low` | `SHARED_UP : low` | `SHARED_UP : low` | `SHARED_UP : low` | A | – |
| **unknown** | – | – | – | – | – | – | – |

`–` = not rated (counted in `unrated_edge_count`, never a violation). The `api_call` edge type from presentation/state to `api` is **allowed** (calling an API over HTTP is the intended path).

### Content/structure rules outside the matrix
| Violation type | Severity | Rule |
|---|---|---|
| `CLIENT_DB_ACCESS` | critical | `"use client"` file imports or calls a **direct database client** (Prisma, Drizzle, Mongoose, Knex, pg, raw SQL), or imports a module with `exports_db_client` |
| `CLIENT_BAAS_ACCESS` (P) | high | `"use client"` file uses a BaaS SDK client (supabase-js, Firebase) — safe only with enforced RLS/rules, which cannot be verified statically (OQ-07). Configurable up to critical |
| `PRES_DB_DIRECT` | high | presentation file (incl. server `page.tsx`) accesses a database directly (`db_access` edge) |
| `MIXED_HANDLER` | medium | route handler/server action containing validation + business logic + DB access (RL-VIOL-07) |
| `FEATURE_INTERNALS` | medium | feature A imports a non-index file of feature B (RL-VIOL-08) |
| Type-only edges | severity − 1 level (min `low`); `CLIENT_DB_ACCESS` exempt when type-only | RL-VIOL-05 |
| Test/config files | excluded as source of violations | RL-VIOL-02 |

Per-file `violation_count` = violations where the file is the **source**; `violation_score` = Σ weights. Repo `weighted_violation_ratio` = Σ weights / max(1, rated dependency edges).

## 9. Diagram definition structure

Contract `diagram` v1 (illustrative, abbreviated):

```jsonc
{
  "schema_version": "1.0",
  "diagram_type": "layered_architecture",
  "status": "available",            // available | unavailable | failed | needs_input
  "result": "has_content",           // has_content | none_found (e.g. no cycles)
  "unavailable": null,               // { "code": "NO_SCHEMA_EVIDENCE", "reason": "no database schema found" }
  "failure": null,                   // { "code": "RENDER_ERROR", "message": "…" }
  "metadata": {
    "repository": { "id": "…", "full_name": "org/repo", "is_private": true },
    "commit_sha": "…", "branch": "main",
    "graph_snapshot_id": "…", "graph_hash": "…",
    "extractor_version": "1.0.0", "generator_version": "1.0.0",
    "options": { "detail_level": "folder", "filters": {}, "color_mode": "layer" },
    "options_hash": "…", "generated_at": "2026-12-09T…Z",
    "comparison": null,              // { base_snapshot_id, head_snapshot_id, compatible }
    "estimated": false, "estimated_reasons": []
  },
  "view": { "layout": { "engine": "dot", "direction": "TB", "seed": 42 }, "color_mode": "layer" },
  "nodes": [ { "id": "src/lib/db.ts", "kind": "file", "label": "db.ts", "group": "src/lib",
               "position": { "x": 120, "y": 340 }, "size": 24,
               "style": { "fill": "#…", "stroke": "#…", "shape": "round-rectangle", "dash": false, "opacity": 1, "badges": ["god","hub"] },
               "attrs": { "layer": "data", "role": "service", "loc": 212, "fan_in": 9, "fan_out": 3 },
               "source_ids": ["src/lib/db.ts"], "diff_status": null } ],
  "edges": [ { "id": "…", "source": "…", "target": "…", "kind": "imports_runtime", "weight": 3,
               "style": { "color": "#CF222E", "width": 4, "dash": false, "arrow": "triangle" },
               "attrs": { "is_violation": true, "severity": "high", "reason": "…", "evidence": [{ "file": "…", "line": 12 }] },
               "underlying_edge_ids": ["…"], "diff_status": null } ],
  "groups": [ { "id": "src/lib", "label": "src/lib", "kind": "folder", "member_count": 14, "expanded": false } ],
  "panels": [],                      // circular-dependency: one per cycle { id, title, node_ids, edge_ids, cycle_path }
  "unresolved": [],                  // API/data-flow: separate list, never edges
  "notes": [ { "kind": "grouping", "text": "showing 150 of 412 files, grouped by folder" } ],
  "legend": { "items": [ { "kind": "color", "label": "Presentation", "value": "#…" }, { "kind": "line", "label": "Layer violation (high)", "value": "solid-red-thick" } ] },
  "stats": { "total_nodes": 412, "shown_nodes": 150, "total_edges": 1033, "shown_edges": 480 },
  "summary": {}                      // comparison summary when applicable
}
```

Invariants (checked by M5-F39): every `nodes[].source_ids` ∈ snapshot nodes (or folders/schema entities); every `edges[].underlying_edge_ids` ∈ snapshot edges; aggregated `weight` = Σ underlying weights; no edge with `unresolved` origin; `stats` consistent with `notes`.

## 10. Node features for the GNN

All raw values stored in `graph_nodes.features_raw`; normalized in `features_norm`. **Normalization rules (RL-FEAT-02):**
- *Count/size/skewed* features (marked **P**) → percentile rank within the repository, average rank for ties, scaled to [0,1] (`(rank−1)/(n−1)`; `n=1` ⇒ 0.5).
- *Unbounded signed or roughly symmetric* features (marked **Z**) → z-score `(x−μ)/σ` with population σ; σ = 0 ⇒ 0; clipped to [−5, 5].
- *Already bounded* (marked **B**: ratios, flags, one-hots, confidence, `maintainability_index/100`) → unchanged.
- Nullable features: null → raw `null`, normalized `0`, plus mask feature implicit by flag `has_classes` (NF-36 only).
- Statistics (μ, σ, min, max, n) stored in `graph_snapshots.normalization_stats`. Normalization never applies to flags/one-hots.

| ID | Feature | Group | Norm | Definition |
|---|---|---|---|---|
| NF-01 | loc | size | P | physical lines |
| NF-02 | sloc | size | P | non-blank, non-comment lines |
| NF-03 | function_count | size | P | functions/methods/arrows |
| NF-04 | export_count | size | P | exported bindings |
| NF-05 | import_count | size | P | import declarations + requires |
| NF-06 | class_count | size | P | |
| NF-07 | component_count | size | P | React components defined |
| NF-08 | type_decl_count | size | P | interfaces + type aliases + enums |
| NF-09 | cc_avg | complexity | P | mean cyclomatic over functions (0 if none) |
| NF-10 | cc_max | complexity | P | |
| NF-11 | cc_sum | complexity | P | |
| NF-12 | cognitive_avg | complexity | P | |
| NF-13 | cognitive_max | complexity | P | |
| NF-14 | max_nesting_depth | complexity | P | |
| NF-15 | longest_function_loc | complexity | P | |
| NF-16 | max_params | complexity | P | |
| NF-17 | max_statements | complexity | P | |
| NF-18 | max_nested_callbacks | complexity | P | |
| NF-19 | functions_over_cc_15 | complexity | P | count with cc > 15 |
| NF-20 | functions_over_loc_50 | complexity | P | count with loc > 50 |
| NF-21 | maintainability_index | maintainability | B | MI/100 (0–1) |
| NF-22 | halstead_volume | maintainability | P | |
| NF-23 | halstead_difficulty | maintainability | P | |
| NF-24 | halstead_effort | maintainability | P | |
| NF-25 | comment_ratio | maintainability | B | comment_lines / loc |
| NF-26 | duplication_ratio | maintainability | B | duplicated lines / loc (0 if not computed + flag in repo vector) |
| NF-27 | mi_band | maintainability | B | 0 red, 0.5 yellow, 1 green |
| NF-28 | smell_count | maintainability | P | findings from M3 on this file |
| NF-29 | fan_in | coupling | P | distinct internal files depending on this file (all dependency edge types) |
| NF-30 | fan_out | coupling | P | distinct internal files this file depends on |
| NF-31 | instability | coupling | B | fan_out/(fan_in+fan_out), 0 if both 0 |
| NF-32 | cbo | coupling | P | distinct coupled files (in ∪ out) |
| NF-33 | external_dep_count | coupling | P | distinct npm packages used |
| NF-34 | fan_in_runtime | coupling | P | runtime-only |
| NF-35 | fan_out_runtime | coupling | P | runtime-only |
| NF-36 | lcom4_max | coupling/cohesion | P | max LCOM4 over classes; 0 when none; `has_classes` mask |
| NF-37 | in_cycle | graph | B | 0/1 |
| NF-38 | cycle_group_size | graph | P | size of its SCC (0 if none) |
| NF-39 | betweenness | graph | P | |
| NF-40 | pagerank | graph | P | |
| NF-41 | depth_from_entry | graph | P | shortest depth; unreachable ⇒ max_depth+1 |
| NF-42 | folder_depth | graph | P | |
| NF-43 | reachable_from_entry | graph | B | 0/1 |
| NF-44 | is_hub | graph | B | top-N hub |
| NF-45 | is_god_module | graph | B | |
| NF-46 | is_dead_candidate | graph | B | |
| NF-47..53 | layer one-hot (presentation, state, logic, data, api, shared, unknown) | layer | B | |
| NF-54 | layer_confidence | layer | B | |
| NF-55 | layer_conflict | layer | B | 1 if cross-level conflict noted |
| NF-56 | violation_count | violations | P | |
| NF-57 | violation_score | violations | P | severity-weighted |
| NF-58 | critical_count | violations | P | |
| NF-59 | high_count | violations | P | |
| NF-60 | medium_low_count | violations | P | |
| NF-61 | any_count | ts hygiene | P | explicit `any` |
| NF-62 | ts_ignore_count | ts hygiene | P | |
| NF-63 | ts_expect_error_count | ts hygiene | P | |
| NF-64 | non_null_assertion_count | ts hygiene | P | |
| NF-65 | is_client | react/next | B | |
| NF-66 | is_server_directive | react/next | B | |
| NF-67 | hooks_used_count | react/next | P | distinct hooks |
| NF-68 | props_count_max | react/next | P | max props across components |
| NF-69 | is_barrel | react/next | B | |
| NF-70 | has_matching_test | tests | B | |
| NF-71..73 | is_test, is_config, is_entry_point | flags | B | |
| NF-74..85 | role one-hot (12 roles) | role | B | |
| NF-86..89 | execution_zone one-hot (client, server, shared, unknown) | zone | B | |

GNN export tensor layout (HO-01): `x_raw[N×89]`, `x_norm[N×89]`, `feature_names[89]`, `edge_index_by_type{type:[2×E_t]}`, `edge_attr_by_type{type:[E_t×k]}` with k = [weight_log1p, is_type_only, is_dynamic, via_barrel, crosses_folder, crosses_feature, crosses_server_client, is_violation, severity_weight], `node_ids[N]` (sorted), `repo_vector[55]`, `repo_vector_names`, `meta{repository, commit_sha, graph_hash, schema_version, extractor_version, config_hash, too_small}`. Only `file` nodes enter `x`; external/db nodes are exported as optional separate tables. Containment is exported separately and is not a message-passing edge.

## 11. Repo-level vector and findings schema

| ID | Field | Definition |
|---|---|---|
| RV-01..06 | file_count, total_loc, avg_loc, median_loc, p90_loc, test_file_ratio | size |
| RV-07..13 | node_count, dependency_edge_count, density (E/(N(N−1))), weak_component_count, mean_degree, longest_dependency_chain, max_depth_from_entry | graph |
| RV-14..17 | cycle_count, largest_cycle_size, files_in_cycles_ratio, barrel_cycle_count | cycles |
| RV-18..24 | max_fan_in, max_fan_out, god_module_count, hub_count, max_pagerank, max_betweenness, avg_instability | coupling/centrality |
| RV-25..26 | dead_file_count, dead_file_ratio | dead |
| RV-27..34 | cross_folder_edge_ratio, cross_feature_edge_ratio, weighted_violation_ratio, unknown_layer_ratio, client_file_ratio, files_over_300_loc_ratio, type_only_edge_ratio, barrel_file_ratio | ratios |
| RV-35..39 | violation_total, critical, high, medium, low counts | violations |
| RV-40..42 | modularity_q_community, modularity_q_folder, modularity_gap | modularity |
| RV-43..45 | avg_cc, avg_mi, duplication_ratio_repo | quality |
| RV-46..50 | any_per_kloc, ts_strict, avg_cognitive, comment_ratio_repo, tech_debt_ratio_est | quality 2 |
| RV-51..55 | unresolved_ratio, too_small, is_monorepo, app_router_present, pages_router_present | context |

Ratios computed on **analyzable files** (RULES RL-FEAT-01).

**Finding object** = `findings` columns above; `evidence` shape: `{ "files": [...], "edges": [edge_id...], "lines": [{file,line}], "metric": {"name","value","threshold","source"}, "cycle_id": n }`.

## 12. Storage and versioning rules

| ID | Rule |
|---|---|
| RL-STORE-01 | A snapshot becomes visible only through one atomic DB transaction at the end of a job; a failed job leaves **no** snapshot rows. |
| RL-STORE-02 | Triggers reject `UPDATE`/`DELETE` on all snapshot-child tables for clients and service role, except through `delete_repository_data(repo_id)` (owner-confirmed hard delete). |
| RL-STORE-03 | Re-analysis (same repo/SHA included) always creates a new job + snapshot; `graph_hash` equality across them is the determinism check. |
| RL-STORE-04 | Snapshots keep the `extractor_version` and `config_hash`; comparison across differing values is flagged incompatible. |
| RL-STORE-05 | Diagram definitions are immutable and unique per (snapshot, compare snapshot, type, options hash, generator version); a new snapshot never reuses another snapshot's cache. |
| RL-STORE-06 | Source code is not stored. Only `content_hash`, line ranges and bounded identifiers/URL patterns appear in tables. |
| RL-STORE-07 | Disconnecting GitHub, archiving a repository, or changing profile never deletes snapshots (FR2.4). |
| RL-STORE-08 | GNN export objects are write-once (`upsert=false`) with SHA-256 recorded in `graph_snapshots`. |

## 13. Entity-relationship overview

```mermaid
erDiagram
  PROFILES ||--o| GITHUB_CONNECTIONS : has
  PROFILES ||--o{ REPOSITORIES : owns
  PROFILES }o--o| UNIVERSITIES : "affiliated with"
  REPOSITORIES ||--o{ ANALYSIS_JOBS : requests
  ANALYSIS_JOBS ||--o| ANALYSIS_SNAPSHOTS : produces
  ANALYSIS_JOBS ||--o{ ANALYSIS_JOB_EVENTS : logs
  ANALYSIS_CONFIGS ||--o{ ANALYSIS_SNAPSHOTS : "used by"
  ANALYSIS_SNAPSHOTS ||--o{ FILE_METRICS : has
  ANALYSIS_SNAPSHOTS ||--o{ CODE_SYMBOLS : has
  ANALYSIS_SNAPSHOTS ||--o{ FINDINGS : has
  ANALYSIS_SNAPSHOTS ||--o{ SCHEMA_ENTITIES : has
  SCHEMA_ENTITIES ||--o{ SCHEMA_FIELDS : has
  ANALYSIS_SNAPSHOTS ||--|| GRAPH_SNAPSHOTS : "graph of"
  GRAPH_SNAPSHOTS ||--o{ GRAPH_NODES : has
  GRAPH_SNAPSHOTS ||--o{ GRAPH_EDGES : has
  GRAPH_SNAPSHOTS ||--o{ GRAPH_FOLDERS : has
  GRAPH_SNAPSHOTS ||--o{ GRAPH_UNRESOLVED : has
  GRAPH_SNAPSHOTS ||--o{ GRAPH_CYCLES : has
  GRAPH_SNAPSHOTS ||--o{ DIAGRAM_DEFINITIONS : "viewed as"
  GRAPH_SNAPSHOTS ||--o{ GRAPH_DIFFS : "compared in"
  REPOSITORIES ||--o{ COMMIT_COMPARISONS : compares
```


## 14. Platform administration schema (Module 13)

Migration `supabase/migrations/202612110001_module13_platform_admin.sql`. Full column rules, triggers and RPC contracts: [ADMIN_SPECIFICATION.md §13.6–13.7](ADMIN_SPECIFICATION.md). *(Specified; not yet applied — see [modules/MODULE_13.md](modules/MODULE_13.md).)*

### `admin_audit_log` (append-only, hash-chained)
`id uuid PK`, `seq bigint identity unique`, `created_at`, `source` (`admin_ui`,`sql`,`system`), `actor_user_id` (no FK), `actor_label`, `action` (enum `admin_action`: `user_disabled`, `user_enabled`, `user_email_revealed`, `job_diagnostic_viewed`, `diagnostic_guard_triggered`, `audit_exported`, `admin_role_granted`, `admin_role_revoked`, `auth_sync_retried`), `target_type` (`user`,`job`,`role`,`audit`), `target_user_id` (no FK), `target_id`, `target_label`, `reason_code`, `reason_text` (≤ 500), `before_state jsonb`, `after_state jsonb`, `request_id`, `ip_hash`, `user_agent_family`, `meta jsonb`, `prev_hash`, `row_hash`. RLS enabled + forced; **zero** privileges for `anon`/`authenticated`; `UPDATE/DELETE/TRUNCATE` blocked by trigger; sole writer `public._admin_audit_write()`; read only via `admin_list_audit` / `admin_export_audit`.

### Functions
`admin_assert`, `admin_user_stats`, `admin_list_users`, `admin_get_user`, `admin_reveal_user_email`, `admin_set_account_status`, `admin_job_summary`, `admin_list_jobs`, `admin_get_job`, `admin_failure_breakdown`, `admin_list_audit`, `admin_export_audit`, `admin_verify_audit_chain` — all `SECURITY DEFINER`, `search_path=''`, executable by `authenticated` only, each beginning with `admin_assert()`.

### Changes to existing objects
| Object | Change |
|---|---|
| `user_roles` | trigger `audit_user_roles_change` (insert/delete → audit row, `source='sql'`) |
| `claim_next_job()` | skips jobs whose owner `account_status <> 'active'` |
| `reap_stale_jobs()` | writes a minimal `job_diagnostic/1` row when failing a job as `WORKER_LOST` |
| `auth_event_type` | adds `admin_access_denied` |
| `analysis_jobs.failure_code` | new catalogue value `ACCOUNT_DISABLED` |
| `analysis_job_diagnostics.diagnostic` | now a validated `job_diagnostic/1` document (≤ 8 KB) written by the worker transaction |
| Indexes | `analysis_jobs(created_at DESC,id)`, `(status,finished_at DESC)`, `(failure_code) WHERE status='failed'`; `profiles(created_at DESC,id)`, `(account_status,created_at DESC)` |

### RLS addendum (extends §6)
| Table / object | anon | authenticated | service role |
|---|---|---|---|
| `admin_audit_log` | none | **none** (admins use RPCs) | insert via `_admin_audit_write` only |
| `admin_*` RPCs | none | EXECUTE; body enforces `is_admin()` | — |
| `analysis_job_diagnostics` | none | none (unchanged; admins read via `admin_get_job`) | worker writes |
