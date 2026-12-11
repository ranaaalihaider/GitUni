# 3. System Design

**Contents:** [3.1 Components](#31-component-breakdown) · [3.2 Data flow](#32-end-to-end-data-flow) · [3.3 Technology choices](#33-technology-choices) · [3.4 Folder structure](#34-folder-and-project-structure) · [3.5 Processing sequence & failure handling](#35-processing-sequence-and-failure-handling) · [3.6 Job lifecycle](#36-analysis-job-lifecycle) · [3.7 Service contracts](#37-service-contracts) · [3.8 Route & API map](#38-route-and-api-map)

## 3.1 Component breakdown

```mermaid
flowchart LR
  B[Browser<br/>Next.js UI] -->|session cookie| W[apps/web<br/>Next.js 16 server<br/>route handlers + RSC]
  W -->|Supabase JS / SQL under RLS| S[(Supabase<br/>Auth · Postgres · Storage · Realtime)]
  W -->|enqueue job row| S
  K[services/worker<br/>Node 22] -->|claim job · persist| S
  K -->|GitHub REST| G[GitHub API]
  K -->|extraction JSON| P[services/graph-service<br/>Python 3.12 FastAPI]
  W -->|user JWT: diagrams, diff| P
  P -->|RLS-scoped read| S
```

| Component | Module(s) | Responsibilities | Does **not** do |
|---|---|---|---|
| `apps/web` (Next.js) | M1, M2, M3, M4, M5 UI; shell | Auth pages, profile, GitHub connect/callback, repo import UI, job status, results tabs, graph/diagram viewer (Cytoscape.js), export download | Never holds GitHub tokens in the browser; never runs analysis |
| Supabase Auth | M1 | Email/password, GitHub provider, sessions, password reset, email verification | Does not store GitHub repo-access tokens (OQ-03) |
| Supabase Postgres + RLS | all | System of record; RLS enforces ownership (SEC-1, SEC-2, SEC-7) | No business logic beyond constraints/triggers/queue functions |
| Supabase Storage | M4 | Private bucket `graph-exports` (GNN export, large artifacts) | Not used for source code |
| Supabase Realtime | M2 | Push `analysis_jobs` status changes to the owner | — |
| `services/worker` (Node 22) | M2, M3, M4 | Claim jobs; GitHub retrieval + validation; file discovery; Tree-sitter + ts-morph extraction; metrics; smells; edge extraction; dependency-cruiser cross-check; call graph-service; **single atomic persist**; cleanup | Never exposes HTTP to browsers; never executes analyzed code; never runs `npm install` |
| `services/graph-service` (Python 3.12, FastAPI, NetworkX, Graphviz) | M4, M5 | **Stateless** compute: layers, violations, node features, normalization, graph analysis, findings, GNN export, diff (M4); diagram building, layout, SVG/PNG/Mermaid/DOT rendering (M5) | Never writes to DB; for diagrams it only reads, using the caller's verified identity under RLS |
| `packages/contracts` | all | Versioned JSON Schemas + TS types: `extraction`, `graph`, `gnn_export`, `diagram` | — |
| `packages/config` | M3, M4, M5, M13 | Editable YAML: `thresholds.yaml`, `nextjs-roles.yaml`, `layers.yaml`, `violations.yaml`, `diagram-options.yaml`, `admin.yaml` | — |
| Admin panel (`apps/web` `/admin/**` + `admin_*` RPCs) | M13 | System-Administrator views: user accounts & status, enable/disable with audit, job monitoring, sanitized failure inspection ([ADMIN_SPECIFICATION.md](ADMIN_SPECIFICATION.md)) | Never reads user content, analysis results, tokens or source; no job mutation; no role management |

Module 3 / Module 4 split (shared architectural dependency, TD-04): M3 owns discovery, parsing, symbol extraction, per-file metrics, smells, and the **resolved import edge set** (needed for coupling, cycles, depth). M4 consumes M3 output and adds the other 14 relationship types, layers, violations, features, graph analysis, storage, export and the viewer. M4 does not re-parse files.

## 3.2 End-to-end data flow

| Step | Actor | Action | Module | Output / event |
|---|---|---|---|---|
| 1 | User | Registers or signs in (email/password or GitHub) | M1 | Supabase session; profile row; ER-01/02 |
| 2 | User | Onboarding: pick category; "Connect GitHub" prompt | M1/M2 | `profiles.category`; `github_connections` (active) |
| 3 | User | Selects repo from list or pastes URL; picks branch and commit | M2 | Normalized repo ref |
| 4 | Web | Validates access + Next.js/TS rules at the commit (RL-VAL) | M2 | `repositories.validation_status` accepted/rejected (ER-04/05) |
| 5 | Web | Creates job `pending` bound to commit SHA | M2 | `analysis_jobs` row (ER-06) |
| 6 | Worker | Claims job → `processing`; downloads archive at SHA | M2 | Temp dir (ER-03) |
| 7 | Worker | Discovery + tsconfig/alias + monorepo resolution | M3 | File list, flags |
| 8 | Worker | Tree-sitter parse + ts-morph symbols + metrics + smells | M3 | `extraction.json` in temp (ER-07 data) |
| 9 | Worker → Graph svc | POST extraction → build nodes/edges, layers, violations, features, analysis | M4 | `graph.json`, `gnn_export.json` (ER-08) |
| 10 | Worker | Validates graph; **one DB transaction** persists snapshot + metrics + graph + findings; uploads GNN export; deletes temp | M3/M4 | Job `completed` (ER-07, ER-09) |
| 11 | User | Opens analysis: metrics, findings, evidence | M3 | UI reads under RLS |
| 12 | User | Opens graph; inspects nodes/edges | M4 | `GraphCanvas`, inspectors |
| 13 | User | Requests a diagram (type, options) | M5 | Web → Graph svc (user JWT) → `diagram_definitions` (ER-10) |
| 14 | User | Exports SVG/PNG/Mermaid/DOT | M5 | Rendered by Graph svc, scanned, streamed |
| 15 | User | Selects two commits → comparison overlay | M2/M4/M5 | `commit_comparisons`, `graph_diffs`, diff diagrams |

## 3.3 Technology choices

| Layer | Choice | Reason | SRS |
|---|---|---|---|
| Web | Next.js 16 (App Router), React 19, TypeScript 5.9 (`strict`) | Mandated; RSC keeps tokens server-side | CON-1 |
| Styling | Tailwind CSS with tokens exported from Stitch + shadcn/ui primitives (Radix) | Stitch emits Tailwind; Radix gives keyboard/ARIA support (USE-5/6) | UI-3 |
| Graph UI | Cytoscape.js 3.33 + `cytoscape-svg`; `preset` layout using positions computed by Graphviz | SRS tool; deterministic layout from server | Table 1.2 |
| Auth | Supabase Auth + `@supabase/ssr` | User-mandated; email/password + GitHub provider built in | FR1.x |
| Database | Supabase Postgres (PG 17 selectable) + SQL migrations + RLS + generated TS types | User-mandated; satisfies PostgreSQL requirement (OQ-01) | CON-3 |
| GitHub | Direct REST via `fetch` (Octokit optional) with own rate-limit layer | Full control over ETag/backoff/redirect-without-auth | CON-9 |
| Worker | Node 22 + `tree-sitter` (+ `tree-sitter-typescript`) + `ts-morph` 27 + `dependency-cruiser` 17 + `jscpd` | Node is required for ts-morph/depcruise | CON-2, CON-5 |
| Graph service | Python 3.12, FastAPI 0.115, NetworkX 3.4, Graphviz 12, Pydantic | SRS stack; NetworkX gives SCC/PageRank/betweenness/Louvain; Python reused by Phase 2 | CON-2 |
| Queue | Postgres table + `claim_next_job()` with `FOR UPDATE SKIP LOCKED` | No extra infra; restart-safe | REL-5 |
| Tests | Jest 30 (web, worker), pytest (graph-service), Playwright 1.54 (E2E), pgTAP (RLS) | SRS tools + Python/SQL equivalents | Table 1.2 |
| Packaging | pnpm workspace; Docker images for worker and graph-service; `compose.yaml` | Reproducible | CON-17 |
| Quality gates | ESLint (rules from brief table), `tsc --noEmit`, jscpd, coverage ≥ 80% on new code | Dogfood the thresholds (TD-09) | — |

## 3.4 Folder and project structure

```
Gituni/
├─ Main Document/SRS.pdf
├─ docs/                          # this documentation set
├─ apps/web/                      # Next.js 16
│  ├─ app/
│  │  ├─ (public)/                # home, login, register, forgot/reset
│  │  ├─ (onboarding)/            # category, connect-github
│  │  ├─ (app)/                   # repositories, repositories/[id], analyses/[id]/{metrics,findings,graph,diagrams}, compare, settings
│  │  ├─ u/[username]/            # public profile
│  │  ├─ auth/callback/           # Supabase OAuth/email callback
│  │  └─ api/{github,repositories,analyses,diagrams,comparisons}/
│  ├─ features/{auth,profile,github,repositories,analysis,graph,diagrams}/   # UI + hooks + server actions per feature
│  ├─ components/{ui,graph,diagrams}/    # primitives, GraphCanvas, InspectorPanel
│  ├─ lib/{supabase,github,errors,validation,crypto}/
│  └─ proxy.ts                    # session refresh + route gating (Next 16 name for middleware)
├─ services/
│  ├─ worker/src/{queue,github,retrieval,discovery,parse,semantic,metrics,smells,schema,edges,depcruise,persist,cli}/
│  └─ graph-service/app/{api,layers,violations,features,analysis,export,diff,diagrams/{builders,layout,render,verify}}/
├─ packages/{contracts,config}/
├─ supabase/{config.toml,migrations/,seed.sql,tests/}
├─ fixtures/                      # F01…F22 (see TESTING_AND_VALIDATION §9.1)
├─ docker/ · compose.yaml · .github/workflows/
└─ .env.example (committed) · .env.local (git-ignored)
```

Rules: each file ≤ 300 LOC, each function ≤ 50 LOC (brief table) — enforced by ESLint; feature folders expose a public `index.ts`; no cross-feature deep imports.

## 3.5 Processing sequence and failure handling

| Stage (`analysis_jobs.stage`) | Module | On failure → `failure_code` | Retriable | Cleanup / effect |
|---|---|---|---|---|
| `queued` | M2 | — | — | — |
| `validating` | M2 | `REPO_NOT_FOUND_OR_INACCESSIBLE`, `NOT_NEXTJS`, `NOT_TYPESCRIPT`, `TS_NOT_PRIMARY`, `NO_SOURCE_FILES`, `REPO_EMPTY`, `REPO_TOO_LARGE` | No (rejection; recorded on repository) | No job processing |
| `retrieving` | M2 | `GITHUB_RATE_LIMITED`, `GITHUB_UNAVAILABLE`, `GITHUB_TIMEOUT` (**retriable**); `GITHUB_AUTH_REVOKED` (retriable after reconnect); `ARCHIVE_TOO_LARGE`, `ARCHIVE_UNSAFE` (no) | per code | Delete temp dir |
| `discovering` | M3 | `NO_SOURCE_FILES`, `CONFIG_UNREADABLE` (tsconfig unreadable → fallback defaults + warning, not failure) | No | — |
| `parsing` | M3 | Per-file failures logged and skipped; `TOO_MANY_PARSE_FAILURES` if > 30% files fail | No | — |
| `metrics` | M3 | `METRICS_FAILED` | Yes (once automatically) | — |
| `relationships` | M4 | `RELATION_EXTRACTION_FAILED` | Yes | — |
| `graph_building` | M4 | `GRAPH_SERVICE_UNAVAILABLE` (retriable), `GRAPH_INVALID` (no) | per code | — |
| `persisting` | M3/M4 | `PERSIST_FAILED` (transaction rolled back, nothing visible) | Yes | Rollback |
| `queued` (account disabled by admin, M13) | M13 | `ACCOUNT_DISABLED` | Yes (owner can retry after re-enable) | Pending job failed by `admin_set_account_status`; `claim_next_job()` skips disabled owners |
| `completed` | — | — | — | Temp dir deleted, snapshot visible |

Global rules: every stage wrapped by a handler that (a) records `failure_code`, a **safe** message and an internal diagnostic with secrets/source stripped (RL-SEC-02), (b) sets `status = failed`, (c) always deletes the temp directory, (d) never touches previously completed snapshots (REL-2). Automatic retries: up to 2 attempts for retriable failures with exponential backoff (30 s, 120 s); manual retry button creates a new job linked by `parent_job_id`.

## 3.6 Analysis job lifecycle

```mermaid
stateDiagram-v2
  [*] --> pending: job created (validated)
  pending --> processing: worker claims (SKIP LOCKED)
  processing --> processing: stage advances / heartbeat
  processing --> completed: atomic persist OK
  processing --> failed: error / limits / stale heartbeat after max attempts
  processing --> pending: worker died, attempts left (stale recovery)
  failed --> [*]
  completed --> [*]
```

| Status | Meaning | UI (UI-6) | Terminal |
|---|---|---|---|
| `pending` | Waiting for worker | grey badge | No |
| `processing` | Worker active; `stage` + `progress` shown | blue badge + progress bar | No |
| `completed` | Snapshot visible and immutable | green badge | Yes |
| `failed` | Reason shown; retry offered when retriable | red badge | Yes |

Invariants: (1) `completed` ⇔ a snapshot row exists; (2) a failed job never owns a snapshot; (3) a job's `commit_sha` never changes; (4) stale = no heartbeat for 120 s; recovery returns the job to `pending` (attempt + 1) or fails it at attempt 3 with `WORKER_LOST`.

## 3.7 Service contracts

| Contract | Direction | Content | Versioning |
|---|---|---|---|
| `extraction` v1 | worker → graph-service | files, symbols, metrics, smells, import edges, raw relationship facts with evidence, unresolved list, schema entities, depcruise report, config hash | `schema_version` semver; breaking change ⇒ major + extractor_version bump |
| `graph` v1 | graph-service → worker | nodes, edges, layers, violations, features, cycles, findings, repo vector, graph hash | same |
| `gnn_export` v1 | graph-service → Storage | HO-01 | same |
| `diagram` v1 | graph-service → web | Diagram definition (DATABASE_SCHEMA §9) | `generator_version` |
| Auth between web and graph-service | web → service | Supabase user JWT (verified via JWKS) for diagrams/diff; shared secret + job-scoped call for worker | See SECURITY_AND_PRIVACY §7.8 |

## 3.8 Route and API map

| Route / endpoint | Purpose | Module |
|---|---|---|
| `/` | Landing (Stitch) | SH |
| `/login`, `/register`, `/forgot-password`, `/reset-password`, `/auth/callback` | Auth | M1 |
| `/onboarding/category`, `/onboarding/connect-github` | Onboarding | M1 |
| `/settings/profile`, `/settings/connections` | Profile + GitHub connection | M1/M2 |
| `/u/[username]` | Public profile | M1 |
| `POST /api/github/connect/start`, `GET /api/github/callback`, `POST /api/github/disconnect`, `POST /api/github/upgrade-private` | Connect flow | M2 |
| `GET /api/github/repos`, `POST /api/repositories/import`, `GET /api/repositories/[id]/{branches,commits}` | Retrieval | M2 |
| `POST /api/repositories/[id]/analyses`, `POST /api/analyses/[id]/retry` | Jobs | M2 |
| `/repositories`, `/repositories/[id]` | Lists, history | M2/SH |
| `/analyses/[id]/{metrics,findings,graph,diagrams}` | Results | M3/M4/M5 |
| `GET /api/analyses/[id]/evidence?path=&from=&to=` | Live source snippet | M3 |
| `POST /api/diagrams`, `GET /api/diagrams/[id]/export?format=` | Diagram generate/export | M5 |
| `POST /api/comparisons`, `GET /api/comparisons/[id]` | Commit comparison | M2/M4/M5 |
| `/admin`, `/admin/users`, `/admin/jobs`, `/admin/jobs/[id]`, `/admin/audit` | Administration screens (admin only; 404 for others) | M13 |
| `GET /api/admin/users`, `GET /api/admin/users/stats`, `GET /api/admin/users/[id]`, `POST /api/admin/users/[id]/{reveal-email,status,auth-sync}` | User accounts, enable/disable, audited e-mail reveal, ban sync retry | M13 |
| `GET /api/admin/jobs`, `/api/admin/jobs/summary`, `/api/admin/jobs/failures`, `/api/admin/jobs/[id]` | Job monitoring and sanitized failure inspection | M13 |
| `GET /api/admin/audit`, `/api/admin/audit/export`, `/api/admin/audit/verify` | Audit log viewer, CSV export, hash-chain verification | M13 |

All endpoints: authenticate with `getUser()` (server-verified), authorize through RLS or an explicit ownership check, validate input with Zod, return safe errors `{ code, message }`.
