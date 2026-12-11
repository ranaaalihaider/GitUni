# 12. Glossary and References

**Contents:** [12.1 Glossary of terms](#121-glossary-of-terms) · [12.2 SRS traceability index](#122-srs-traceability-index) · [12.3 Standards, papers and metric sources](#123-standards-papers-and-metric-sources) · [12.4 Tools and platform documentation](#124-tools-and-platform-documentation)

## 12.1 Glossary of terms

| Term | Definition in GitUni |
|---|---|
| **Abstractness (`A`)** | Ratio of abstract declarations (`interface`, `type` alias, `abstract class`) to total type/class declarations in a folder module (`RL-MET-14`). |
| **Administrative Audit Log (`admin_audit_log`)** | Append-only, hash-chained PostgreSQL table recording every System Administrator mutation, sensitive read (e-mail reveal, diagnostic view, CSV export), role grant/revoke, and payload-guard trigger (`RL-ADM-10..12`, `SECR-49`). |
| **Analysis Job** | A tracked asynchronous execution record (`analysis_jobs`) pinned to one repository and one 40-char commit SHA, moving through `pending → processing → completed \| failed`. |
| **Analysis Snapshot** | An immutable, version-stamped record (`analysis_snapshots` + `graph_snapshots`) representing all static metrics, symbols, findings, and dependency graph data for one completed job. Never overwritten. |
| **Analyzable File** | A discovered `.ts`, `.tsx`, `.js`, `.jsx`, or `.mjs` source file that is not excluded (`node_modules`, `.next`, `*.d.ts`, minified, generated) and parsed successfully (`ok` or `partial`). Denominators for architectural ratios additionally exclude test and config files (`RL-FEAT-01`). |
| **AST (Abstract Syntax Tree)** | Hierarchical syntactic representation of source code produced by Tree-sitter and the TypeScript compiler (`ts-morph`) without executing the program. |
| **Attributed Dependency Graph** | One directed, typed multigraph per snapshot where nodes represent source files (plus optional external packages and DB models), edges represent proven static relationships (14 types), and nodes/edges carry quantitative features and violation metadata. |
| **Barrel File (`is_barrel`)** | An `index.*` file where re-export statements comprise ≥ 50% of top-level statements (and ≥ 1 re-export). Module 4 resolves re-exports *through* barrels to the defining file (`via_barrel = true`) while retaining `factual_barrel_hop` edges for accurate cycle detection (`RL-EDGE-04`). |
| **Betweenness Centrality** | Fraction of shortest directed dependency paths between all pairs of files that pass through a given file (`RL-GRAPH-03`); identifies architectural bottlenecks/bridges. |
| **CBO (Coupling Between Objects / Files)** | Count of distinct internal files coupled to a file in either direction (`|fan_in_set ∪ fan_out_set|`, `RL-MET-10`). |
| **Cognitive Complexity** | SonarSource measure of how difficult control flow is for a human to understand, penalizing nesting depth and breaks in linear flow (`RL-MET-03`). |
| **Cyclomatic Complexity (`CC`)** | McCabe count of linearly independent execution paths through a function (`1 + decision points`, `RL-MET-02`). |
| **Dead File (`is_dead`)** | An analyzable non-test, non-config, non-entry-point file with `fan_in == 0` across all dependency edge types (`RL-GRAPH-06`). |
| **Distance from Main Sequence (`D`)** | Robert C. Martin's balance indicator `|A + I − 1|` in `[0, 1]`, where values near `0` balance abstractness and stability (`RL-MET-14`). |
| **Entry Point (`is_entry_point`)** | Framework-invoked files (`page`, `layout`, `template`, `route`, `middleware`/`proxy`, `loading`, `error`, `not-found`, metadata routes, `pages/*`, `"use server"` action files) that Next.js loads directly; never flagged as dead code (`RL-NODE-05`). |
| **Estimated (`estimated = true`)** | Explicit label attached to any finding, edge, or diagram relying on heuristic static signals (e.g., `layer_confidence < 0.60`, `MIXED_HANDLER`, API matching when `rewrites()` is configured, or SQALE technical-debt ratio). |
| **Execution Zone** | Runtime boundary classification of a file (`client`, `server`, `shared`, or `unknown`) derived from `"use client"`/`"use server"` directives, Next.js roles, and deterministic reachability (`RL-NODE-06`). |
| **Fan-In / Fan-Out** | `fan_in`: number of distinct internal files depending on a file (afferent coupling `Ca`). `fan_out`: number of distinct internal files a file depends on (efferent coupling `Ce`) (`RL-MET-08`). |
| **God Module (`is_god`)** | A file simultaneously exhibiting high afferent coupling (`fan_in ≥ max(5, P90)`), high efferent coupling (`fan_out ≥ max(8, P90)`), and large size (`loc ≥ 300`) (`RL-FEAT-05`). |
| **Halstead Metrics** | Token-based software science measures (`V` volume, `D` difficulty, `E` effort) computed over runtime operators and operands (`RL-MET-05`). |
| **Hub (`is_hub`)** | One of the top `clamp(round(0.05·n), 3, 10)` files in a repository ranked by `fan_in + fan_out` (`RL-FEAT-04`). |
| **Import Binding Provenance** | Tracking an identifier back through local variable assignments and re-exports to its originating external package import (`RL-PARSE-04`), enabling DB-client and framework detection without `node_modules` installed. |
| **Instability (`I`)** | `fan_out / (fan_in + fan_out)` in `[0, 1]` (`0` = maximally stable/depended-upon; `1` = maximally unstable/dependent) (`RL-MET-09`). |
| **Job Diagnostic (`job_diagnostic/1`)** | Versioned, allow-listed, ≤ 8 KB JSON document stored in server-only `analysis_job_diagnostics` after a failed job, sanitized at write time (`RL-ADM-15/16`) and re-scanned at read time (`RL-ADM-17`) so tokens and private source never appear. |
| **Layer** | Architectural responsibility tier assigned to every file: `presentation`, `state`, `logic`, `data`, `api`, `shared`, or `unknown`, determined via priority cascade `Content → Next.js Role → Folder` (`RL-LAYER`). |
| **Layer Violation** | A dependency edge that breaks the allowed architectural direction (`presentation → state → logic → data`, all → `shared`, `api → logic/data/shared`) or crosses forbidden client/DB boundaries (`DATABASE_SCHEMA §8`, `RL-VIOL`). |
| **LCOM4 (Lack of Cohesion of Methods)** | Number of connected components among a class's methods where edges connect methods sharing an instance field or calling one another (`1` = cohesive; `≥ 2` = split candidate) (`RL-MET-11`). |
| **Maintainability Index (`MI`)** | Composite 0–100 score combining Halstead Volume, Cyclomatic Complexity, and SLOC using the Microsoft Visual Studio normalized formula (`20–100` green, `10–19` yellow, `0–9` red) (`RL-MET-06`). |
| **Minimal Shell (`SH`)** | The small Phase 1 UI wrapper (landing page, nav, repository list, analysis tabs, snapshot selector) built solely to operate and demonstrate Modules 1–5; distinct from Module 12's full dashboard, reports, and AI assistant. |
| **Modularity (`Q`)** | Newman-Girvan graph modularity score comparing internal vs cross-group edge density for Louvain-detected communities (`Q_community`) against physical folder boundaries (`Q_folder`) (`RL-GRAPH-08`). |
| **Profile Category** | User's chosen standard classification (`student`, `developer`, or `recruiter`). Grants equal access to general analysis features while governing university affiliation and Phase 2 leaderboard eligibility (`SRS §2.1`). |
| **RLS (Row Level Security)** | PostgreSQL/Supabase engine-level access control enforcing per-row ownership and privacy predicates on every query. |
| **SCC (Strongly Connected Component)** | Maximal set of ≥ 2 files where every file is reachable from every other file via runtime dependency edges; represents a circular dependency (`RL-GRAPH-01`). |
| **System Administrator** | Privileged platform operator holding `user_roles.role = 'system_admin'` with an active profile (`public.is_admin()`). Accesses strictly operational Module 13 views (`/admin/**`) via allow-listed `admin_*` RPCs without viewing user content, analysis results, tokens, or source (`ADMIN_SPECIFICATION.md`). |
| **Unresolved Reference** | An import, dynamic load, API fetch, or function call whose target cannot be proven statically with certainty; stored in `graph_unresolved` and never drawn as a verified graph edge. |
| **WMC (Weighted Methods per Class)** | Sum of Cyclomatic Complexities of all methods declared in a class (`RL-MET-13`). |

---

## 12.2 SRS traceability index

| SRS section (`Main Document/SRS.pdf`) | Topic | Primary Phase 1 documents |
|---|---|---|
| `§1.1–1.5` (`BO-1`–`BO-3`) | Overview, vision, problem statement, Phase 1 objectives | [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md) |
| `§1.6`, `§1.6.1` (`LI-1`–`LI-14`) | Scope, limitations & constraints | [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md), [RISKS_AND_MITIGATIONS.md](RISKS_AND_MITIGATIONS.md) |
| `§1.7.1–1.7.5`, `§1.7.13` | Module 1–5 and Module 13 feature definitions (`FE-1..6`, `M13 FE-1..4`) | [FEATURE_REQUIREMENTS.md](FEATURE_REQUIREMENTS.md), `docs/modules/MODULE_1..5.md`, [MODULE_13.md](modules/MODULE_13.md), [ADMIN_SPECIFICATION.md](ADMIN_SPECIFICATION.md) |
| `§1.7.6–1.7.12` | Modules 6–12 (out of scope; handover interfaces) | [PROJECT_OVERVIEW.md §1.8](PROJECT_OVERVIEW.md), [DEFINITION_OF_DONE.md §11.3](DEFINITION_OF_DONE.md) |
| `§1.9` (Table 1.2) | Tools and technologies | [SYSTEM_DESIGN.md §3.3](SYSTEM_DESIGN.md), [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md) |
| `§2.1` (Table 2.1) | User classes (`Student`, `Developer`, `Recruiter`, `System Administrator`) | [SECURITY_AND_PRIVACY.md §7.7](SECURITY_AND_PRIVACY.md) |
| `§2.2–2.3` (`OE-1..12`, `CON-1..18`) | Operating environment & design constraints | [PROJECT_OVERVIEW.md §1.7](PROJECT_OVERVIEW.md), [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md) |
| `§2.5` (Table 2.2 `M1–M6`, Table 2.3 `ER-01..10`, `ER-22..28`) | Interface mockups & backend Event–Response table | [FEATURE_REQUIREMENTS.md](FEATURE_REQUIREMENTS.md), [UI_UX_GUIDELINES.md](UI_UX_GUIDELINES.md), [ADMIN_SPECIFICATION.md](ADMIN_SPECIFICATION.md) |
| `§2.6` (Tables 2.4, 2.5, 2.7, 2.8, 2.9, 2.16: `FR1.x`, `FR2.x`, `FR4.x`, `FR5.x`, `FR6.x`, `FR13.x`) | Functional requirements & business rules | [FEATURE_REQUIREMENTS.md §9](FEATURE_REQUIREMENTS.md), [RULES_AND_ALGORITHMS.md](RULES_AND_ALGORITHMS.md), [ADMIN_SPECIFICATION.md](ADMIN_SPECIFICATION.md) |
| `§2.7.1–2.7.4` (`REL-1..6`, `USE-1..7`, `PER-1..7`, `SEC-1..8`) | Non-functional requirements | [SECURITY_AND_PRIVACY.md §7.10](SECURITY_AND_PRIVACY.md), [TESTING_AND_VALIDATION.md §9.9](TESTING_AND_VALIDATION.md) |
| `§2.8.1–2.8.4` (`UI-1..12`, `SI-1..5`, `HI-1..5`, `CI-1..8`) | External interface requirements | [UI_UX_GUIDELINES.md](UI_UX_GUIDELINES.md), [SYSTEM_DESIGN.md §3.7–3.8](SYSTEM_DESIGN.md) |

---

## 12.3 Standards, papers and metric sources

1. **McCabe, T. J. (1976).** *A Complexity Measure.* IEEE Transactions on Software Engineering, SE-2(4), 308–320; and **Watson, A. H. & McCabe, T. J. (1996).** *Structured Testing: A Testing Methodology Using the Cyclomatic Complexity Metric*, **NIST Special Publication 500-235** (`CC ≤ 10`, up to `15` on mature systems).
2. **Campbell, G. A. (2018).** *Cognitive Complexity: An Overview and Evaluation.* SonarSource Whitepaper v1.7 / Rule `S3776` (`≤ 15`).
3. **Halstead, M. H. (1977).** *Elements of Software Science.* Elsevier North-Holland.
4. **Oman, P. & Hagemeister, J. (1992).** *Metrics for Assessing a Software System's Maintainability*, and **Microsoft Visual Studio Code Metrics** normalized 0–100 Maintainability Index (`20–100` green, `10–19` yellow, `0–9` red) & rule `CA1502` (`CC > 25` warning).
5. **ESLint Core & `typescript-eslint` Rules:** `complexity` (default `20`), `max-lines` (`300`), `max-lines-per-function` (`50`), `max-depth` (`4`), `max-params` (`3`), `max-statements` (`10`), `max-nested-callbacks` (`10`), `no-explicit-any`, `ban-ts-comment`, `no-non-null-assertion`.
6. **Visser, J. et al. / Software Improvement Group (SIG) (2016).** *Building Maintainable Software.* O'Reilly (`≤ 15` LOC per unit, `≤ 4` parameters, `≤ 4` branch points).
7. **SonarQube "Sonar way" Quality Gate & Metric Definitions:** New-code duplication `≤ 3%`, test coverage `≥ 80%`, SQALE Technical Debt Ratio ratings (`A ≤ 5%`, `B 6–10%`, `C 11–20%`, `D 21–50%`, `E > 50%`).
8. **Rosenberg, L., Hammer, T., & Shaw, J. (1998).** *Software Metrics and Reliability.* **NASA SATC** (Comment density `20–30%`, `WMC` bands `1–20` / `20–100` / `> 100`, `LCOM` lower is better).
9. **Chidamber, S. R. & Kemerer, C. F. (1994).** *A Metrics Suite for Object Oriented Design.* IEEE TSE, 20(6), 476–493 (`WMC`, `CBO`, `LCOM`); and **Hitz, M. & Montazeri, B. (1995)** (`LCOM4`).
10. **Henry, S. & Kafura, D. (1981).** *Software Structure Metrics Based on Information Flow.* IEEE TSE (`fan-in`, `fan-out`).
11. **Martin, R. C. (2002).** *Agile Software Development: Principles, Patterns, and Practices.* Pearson (Acyclic Dependencies Principle, Instability `I = Ce / (Ca + Ce)`, Abstractness `A`, Distance `D = |A + I − 1|`).
12. **Tarjan, R. (1972).** *Depth-First Search and Linear Graph Algorithms.* SIAM Journal on Computing (Strongly Connected Components); **Brandes, U. (2001)** (Betweenness Centrality); **Blondel, V. D. et al. (2008)** (Louvain Modularity).
13. **ISO/IEC 25010:2011 / 2023.** *Systems and software engineering — Software product Quality Requirements and Evaluation (SQuaRE)* (Maintainability sub-characteristics: modularity, reusability, analysability, modifiability, testability).
14. **Google `web.dev` Core Web Vitals:** `LCP ≤ 2.5 s`, `INP ≤ 200 ms`, `CLS ≤ 0.1` at p75 (enforced on GitUni's own web UI).

---

## 12.4 Tools and platform documentation

- **Next.js 16 & React 19:** App Router, Server Components, Server Actions, `proxy.ts` request interception.
- **TypeScript 5.9 & `ts-morph` 27:** Compiler API, `ts.resolveModuleName`, symbol binder & type checker.
- **Tree-sitter 0.25 (`tree-sitter-typescript`):** Incremental fault-tolerant concrete syntax trees for TS/TSX.
- **`dependency-cruiser` 17 & `jscpd`:** Reference module-dependency validation and token-based clone detection.
- **Supabase Platform:** Supabase Auth (`@supabase/ssr`, OAuth 2.0, JWT JWKS), PostgreSQL 17, Row Level Security, Storage, Realtime.
- **GitHub REST API (`2022-11-28`) & OAuth Apps:** Repository metadata, branches, commits, recursive git trees, tarball archives, rate-limit headers.
- **FastAPI 0.115, NetworkX 3.4, Graphviz 12, Cytoscape.js 3.33:** Graph analysis service, deterministic hierarchical/circular/force layouts, and interactive browser canvas.
- **Google Stitch MCP:** Design reference project `771381651572232023`, screen `node_3777899123899017934` (*GitUni Home — GitHub Technical*).
