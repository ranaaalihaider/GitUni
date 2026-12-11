# 11. Definition of Done and Handover

**Contents:** [11.1 Phase 1 Definition of Done checklist](#111-phase-1-definition-of-done-checklist) · [11.2 End-to-end demonstration script](#112-end-to-end-demonstration-script) · [11.3 Deliverables handed to Phase 2](#113-deliverables-handed-to-phase-2) · [11.4 Handover verification protocol](#114-handover-verification-protocol)

## 11.1 Phase 1 Definition of Done checklist

Phase 1 (30% of GitUni) may be declared **Complete** only when **every** checkbox below is verified with evidence:

### A. Feature & module completion
- [ ] **DoD-01:** All **246 features** across Minimal Shell (`SH-F01..F11`), Modules 1–5 (`P1-M1` through `P1-M5`), and Module 13 (`P1-M13-F01..F40`) in [FEATURE_REQUIREMENTS.md](FEATURE_REQUIREMENTS.md) are implemented against real Supabase/worker/graph-service backends with **zero static or dummy data** (or, for any `Could` stretch item deferred, formal written supervisor sign-off is logged in `TECHNICAL_DECISIONS.md`).
- [ ] **DoD-02:** Sequential module review gates **G1, G2, G3, G4, G5-approval (PROP-1..4), G5, G13-approval (PROP-A..H), and G13** have been completed in order and recorded in [IMPLEMENTATION_PROGRESS.md](IMPLEMENTATION_PROGRESS.md).

### B. Quality, testing & NFR verification
- [ ] **DoD-03:** GitUni's own codebase passes `pnpm lint`, `pnpm typecheck` (`strict: true`, 0 `any`), `pytest`, `jscpd` (≤ 3% duplication), `gitleaks` (0 secrets), and ≥ 80% unit/integration test coverage on new code (`TD-09`).
- [ ] **DoD-04:** 100% of unit, integration, RLS (`pgTAP`), and Playwright E2E test cases (`TC-M1-*` through `TC-M5-*`, `TC-M13-*`, and `TC-SEC-01..09`) in [TESTING_AND_VALIDATION.md](TESTING_AND_VALIDATION.md) pass in CI.
- [ ] **DoD-05:** Reference-tool parity checks pass with zero unexplained divergence against `cloc`, ESLint `complexity`, `eslint-plugin-sonarjs`, and `dependency-cruiser` (`TESTING §9.8`).
- [ ] **DoD-06:** Determinism checks pass: 3 repeated runs on fixtures produce identical `graph_hash`, `gnn_export_sha256`, `definition_hash`, and SVG bytes (`TC-M4-I-12`, `TC-M5-U-05`).
- [ ] **DoD-07:** Automated evidence verification (`M5-F39`) confirms 100% of generated diagrams contain only verified nodes/edges from the stored snapshot.
- [ ] **DoD-08:** Applicable SRS NFR targets are measured on the reference environment and documented in the test report: `REL-1` (≥ 95%), `REL-2` (100%), `REL-3` (≥ 99%), `REL-5` (0 loss), `REL-6` (≥ 95%), `PER-2` (≤ 5 s), `PER-3` (≤ 120 s on ≤ 500 files), `PER-4` (≤ 30 s on ≤ 500 files), `SEC-1..4 & 6..7` (100%), `USE-1` (≥ 80%), `USE-3` (100%), `USE-4` (≥ 80%), `USE-5/6` (100%).

### C. Security, UI & documentation synchronization
- [ ] **DoD-09:** Landing page implements the Stitch reference `node_3777899123899017934` (*GitUni Home — GitHub Technical*), and all authenticated screens maintain the same design tokens, responsive layout (360 px–1920 px, optimized ≥ 1280 px per `UI-4`), and keyboard accessibility (`Lighthouse a11y ≥ 95`).
- [ ] **DoD-10:** No analyzed repository source code, GitHub tokens, or Supabase secret keys exist in DB rows readable by clients, Storage buckets, logs, error payloads, diagram exports, or git history.
- [ ] **DoD-11:** `docker compose up` starts `worker` and `graph-service` cleanly alongside `apps/web` and connects to Supabase project `uezfaiondgwlhirwotao`.
- [ ] **DoD-12:** All Markdown files in `docs/` (including `DATABASE_SCHEMA.md`, `ADMIN_SPECIFICATION.md`, `IMPLEMENTATION_PROGRESS.md`, `TECHNICAL_DECISIONS.md`, and `docs/modules/MODULE_1..5.md` + `MODULE_13.md`) are 100% synchronized with the final schema and code.

---

## 11.2 End-to-end demonstration script

The Phase 1 supervisor/examiner evaluation demo follows this exact live sequence (no pre-baked mock responses):

| Step | Action | Demonstrated capabilities & SRS proof |
|---|---|---|
| **1. Landing & registration** | Open `/` (Stitch home screen) → click **Register** → create a **Student** account (or sign in via **Continue with GitHub**) → complete onboarding (username, self-declared university, profile visibility & leaderboard opt-in toggle) | `SH-F02`, `FR1.1–1.7`, `FR2.1–2.7`, `CON-15`, Recruiter exclusion rule verifiable on second test account |
| **2. Connect GitHub** | From onboarding or Settings → click **Connect GitHub** (`read:user`), then demonstrate optional **Enable private repositories** consent screen | `M2-F01..05`, `LI-2`, `LI-3`, `CON-10`, encrypted server-only token |
| **3. Validation guardrail** | Paste an invalid URL and an unsupported non-Next.js repo URL | Immediate descriptive error (`USE-3`) and recorded `NOT_NEXTJS` rejection (`FR4.3`, `ER-05`, `SEC-6`) |
| **4. Import & run analysis** | Select a real Next.js + TypeScript repository (with App Router, Prisma schema, and ≥ 2 commits) → choose branch & commit → click **Analyze Repository** | Live status progression `pending → processing (stages) → completed` (`FR4.4–4.7`, `UI-6`) |
| **5. Static metrics & evidence** | Open **Metrics** & **Findings** tabs → inspect repo summary, sort files by Cyclomatic Complexity, filter code smells, open a file detail drawer, and click **View Source Evidence** on a finding | `FR5.1–5.9`, `USE-4`, live ≤ 80-line GitHub snippet without stored source (`SEC-1`) |
| **6. Attributed dependency graph** | Open **Graph** tab → inspect layer-coloured nodes, red violation edges, and cycle outlines → click a node and an edge to show metrics, layer confidence/reason, and `file:line` evidence | `FR6.1–6.3`, `FR6.6`, `FR6.7`, `ER-08`, `ER-09` |
| **7. Architecture diagrams & exports** | Open **Diagrams** tab → switch through Folder, Dependency, Component Composition, Route Structure, Layered Architecture, Circular Dependency, Server/Client Boundary, API/Data-Flow, and ER diagrams (plus show an `unavailable` Class diagram reason if `< 3` classes) → expand/collapse a folder group → focus 2-hop neighbourhood → export **SVG**, **PNG**, and **Mermaid** | `FR6.4`, `FR6.5`, `FR6.8`, `FR6.9`, `ER-10`, `LI-7`, legend + commit metadata in exports |
| **8. Two-commit comparison** | Select an earlier commit and the head commit of the repository → open comparison overlay on Layered Architecture & Dependency diagrams | Added (green), removed (red), modified (orange) nodes/edges, Δ violations/cycles summary (`M2-F23`, `M4-F50`, `M5-F34..37`) |
| **9. Reanalysis & disconnect resilience** | Trigger **Reanalyze** (confirm prior snapshot remains untouched) and demonstrate that disconnecting GitHub preserves completed snapshots | `FR2.4`, `FR4.8`, `ER-23`, `REL-2` |
| **10. Platform administration** | Sign in as a bootstrapped System Administrator → open `/admin/users` (show masked e-mails, statuses, audited e-mail reveal) → disable a test user with reason + typed confirmation (confirm immediate `/account-disabled` block and audit row) → re-enable user → open `/admin/jobs` & `/admin/jobs/[id]` on a failed job (show sanitized `job_diagnostic/1` with zero tokens/source) → verify hash chain on `/admin/audit` → confirm non-admin gets 404/403 | `FR13.1–FR13.4`, `ER-25–ER-28`, `BO-10`, `SEC-1`, `SEC-3` |

---

## 11.3 Deliverables handed to Phase 2

Phase 2 modules (`M6`–`M12`) consume the following frozen, versioned artifacts without modifying Phase 1 tables:

| Handover ID | Artifact | Exact format & location | Consumed by |
|---|---|---|---|
| `HO-01` | **GNN-ready graph export** | Gzipped JSON (`gnn_export` v1.0) in private Supabase Storage bucket `graph-exports/{user_id}/{snapshot_id}/gnn_export.json.gz`, referenced by `graph_snapshots.gnn_export_path` + `gnn_export_sha256`. Contains `x_raw[N×89]`, `x_norm[N×89]`, `feature_names[89]`, `edge_index_by_type`, `edge_attr_by_type[E_t×9]`, `node_ids[N]`, `repo_vector[55]`, `repo_vector_names[55]`, `meta` | **M6** (PyTorch Geometric dataset loader & GNN inference) |
| `HO-02` | **Per-file static metrics** | `public.file_metrics` rows keyed by `(snapshot_id, path)` containing raw LOC, CC, cognitive, Halstead, MI, coupling, cohesion, TS hygiene, React/Next facts, and `content_hash` | **M6, M7, M9, M12** |
| `HO-03` | **Repo-level feature vector** | `graph_snapshots.repo_vector` (`RV-01..RV-55`) + `analysis_snapshots.repo_metrics` | **M6, M9, M10, M11, M12** |
| `HO-04` | **Evidence-backed findings** | `public.findings` rows with stable `rule_id` (`SM-*`, `AR-*`), `category`, `severity`, `path`, `line_start..line_end`, `evidence` JSON (files, edge IDs, metric vs threshold, cycle ID), and `estimated` boolean | **M7** (recommendations), **M12** (reports & grounded AI assistant) |
| `HO-05` | **Layers, violations & graph topology** | `graph_nodes` (`layer`, `layer_confidence`, `layer_reason`, `violation_count`, `violation_score`, `in_cycle`, `is_hub`, `is_god`, `is_dead`), `graph_edges` (14 typed relations + violation metadata), `graph_cycles`, `graph_unresolved` | **M6, M7** (GNN explainability overlay), **M12** |
| `HO-06` | **Cached diagram definitions & renderer** | `public.diagram_definitions` (`diagram` v1.0 JSON) + `graph-service` `/diagrams/export` endpoints (`svg`, `png`, `mermaid`, `dot`) | **M12** (PDF/HTML report embedding & dashboard) |
| `HO-07` | **Commit-pair graph diffs** | `public.commit_comparisons` and `public.graph_diffs` (added/removed/modified nodes & edges, new/resolved violations, new/broken cycles, metric deltas) | **M9** (full repository & commit comparison module) |
| `HO-08` | **Technology & schema evidence** | `graph_nodes(kind='external_package')`, `graph_edges(type='external_use')`, `analysis_snapshots.workspace_info`, and `schema_entities/fields/relations` | **M8** (technology detection & developer skill assessment) |
| `HO-09` | **Immutable snapshot & profile foundation** | `profiles` (`category`, `university_id`, `profile_visibility`, `leaderboard_opt_in`, `account_status`), `user_roles`, `analysis_jobs` (`failure_code`, sanitized `failure_diagnostic`), `analysis_snapshots`, `analysis_configs` | **M10, M11, M13** (leaderboards, university analytics, admin job/user management) |
| `HO-10` | **Shared contracts package** | `packages/contracts` JSON Schemas (`extraction`, `graph`, `gnn_export`, `diagram` v1.0) with TypeScript & Python Pydantic bindings | **M6–M13** |
| `HO-11` | **Headless batch analysis CLI** | `services/worker` CLI command (`pnpm --filter worker analyze-batch`) accepting a list of public repo URLs/commits or local directories and emitting `gnn_export.json.gz` datasets without UI clicks | **M6** (training/evaluation corpus construction & human-review labelling prep) |
| `HO-12` | **Immutable admin audit log & `job_diagnostic/1` standard** | Append-only hash-chained `public.admin_audit_log` + `_admin_audit_write()` + `admin_*` `SECURITY DEFINER` RPC pattern + two-stage sanitized `job_diagnostic/1` contract | **M6, M10, M12** (GNN job failure diagnostics, leaderboard moderation audit, report/AI abuse review) |

---

## 11.4 Handover verification protocol

Before starting Module 6, Person B executes a stand-alone Python verification script (read-only test, not production code) that:
1. Loads 5 exported `gnn_export.json.gz` files produced by `HO-11` into a `torch_geometric.data.HeteroData` / `Data` object in memory.
2. Verifies `x_norm.shape == (N, 89)`, `len(repo_vector) == 55`, `0 ≤ edge_index < N` for every edge type, and zero `NaN` or `Inf` entries.
3. Confirms `gnn_export_sha256` matches the SHA-256 of the downloaded Storage object and `graph_hash` matches `graph_snapshots`.
