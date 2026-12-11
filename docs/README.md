# GitUni – Phase 1 Development Documentation (Modules 1–5 + Module 13)

> **Status:** Modules 1–5 implemented & verified; **Module 13 (Platform Administration)** added to Phase 1 scope (specification complete, awaiting `G13-approval`).
> **Last updated:** 2026-12-11 · **Source of truth:** `Main Document/SRS.pdf` (GitUni SRS, COMSATS Islamabad)
> **Phase weight:** Phase 1 = 30% of the whole GitUni project.

## Table of contents

| # | Document | File | Purpose |
|---|----------|------|---------|
| 1 | Phase overview | [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md) | Goal, scope, "done", inputs/outputs, assumptions |
| 2 | Feature list & traceability | [FEATURE_REQUIREMENTS.md](FEATURE_REQUIREMENTS.md) | Every feature with ID, priority, SRS mapping, build set |
| 3 | System design | [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md) | Components, data flow, stack, folders, job lifecycle |
| 4 | Data specification | [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) | Tables, graph schema, layers, violations, GNN features, diagram JSON |
| 5 | Rules & algorithms | [RULES_AND_ALGORITHMS.md](RULES_AND_ALGORITHMS.md) | Step-by-step rules, metric formulas, thresholds, edge cases |
| 6 | Diagram specification | [DIAGRAM_SPECIFICATION.md](DIAGRAM_SPECIFICATION.md) | 12 diagram types, scaling, interaction, export, Module 5 proposal |
| 7 | Security & privacy | [SECURITY_AND_PRIVACY.md](SECURITY_AND_PRIVACY.md) | Passwords, sessions, OAuth, tokens, RBAC, SEC verification |
| 8 | Task breakdown & work plan | [MASTER_IMPLEMENTATION_PLAN.md](MASTER_IMPLEMENTATION_PLAN.md) | Work packages, tasks, 2-person split, milestones, 100% checklist |
| 9 | Testing & validation | [TESTING_AND_VALIDATION.md](TESTING_AND_VALIDATION.md) | Fixtures, test cases, acceptance criteria |
| 10 | Risks & mitigations | [RISKS_AND_MITIGATIONS.md](RISKS_AND_MITIGATIONS.md) | Risk register, honest limitations |
| 11 | Definition of done & handover | [DEFINITION_OF_DONE.md](DEFINITION_OF_DONE.md) | Final checklist, demo script, Phase 2 handover |
| 12 | Glossary & references | [GLOSSARY_AND_REFERENCES.md](GLOSSARY_AND_REFERENCES.md) | Terms, SRS sections, standards, tools |
| 13 | Platform administration spec | [ADMIN_SPECIFICATION.md](ADMIN_SPECIFICATION.md) | Module 13 architecture, DDL, `admin_*` RPCs, diagnostic sanitizer, threat model, UI |

Supporting documents (requested in the project brief):

| Document | File |
|----------|------|
| UI/UX guidelines + Stitch protocol | [UI_UX_GUIDELINES.md](UI_UX_GUIDELINES.md) |
| Supabase integration | [SUPABASE_INTEGRATION.md](SUPABASE_INTEGRATION.md) |
| Technical decisions log | [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md) |
| **Open questions & assumptions** | [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) |
| Implementation progress (live) | [IMPLEMENTATION_PROGRESS.md](IMPLEMENTATION_PROGRESS.md) |
| Module trackers | [MODULE_1](modules/MODULE_1.md) · [MODULE_2](modules/MODULE_2.md) · [MODULE_3](modules/MODULE_3.md) · [MODULE_4](modules/MODULE_4.md) · [MODULE_5](modules/MODULE_5.md) · [MODULE_13](modules/MODULE_13.md) |

## ID conventions (used everywhere)

| Prefix | Meaning | Example |
|--------|---------|---------|
| `P1-Mn-Fnn` | Feature of module *n* (`SH` = minimal shell) | `P1-M3-F17` |
| `T-Mn-nn` | Task (T-M0 = foundation) | `T-M2-07` |
| `TC-Mn-U/I/E-nn` | Unit / Integration / End-to-end test case | `TC-M4-I-12` |
| `RL-<area>-nn` | Rule or algorithm step | `RL-LAYER-03` |
| `EC-nn` | Edge case | `EC-09` |
| `NF-nn` / `RV-nn` | Node feature / repo-level vector field | `NF-24` |
| `DG-nn` | Diagram type | `DG-09` |
| `SECR-nn` | Security rule | `SECR-05` |
| `RSK-nn` | Risk | `RSK-04` |
| `OQ-nn` | Open question / assumption | `OQ-03` |
| `TD-nn` | Technical decision | `TD-07` |
| `HO-nn` | Handover item to Phase 2 | `HO-01` |
| `A-nn` | Assumption (in overview) | `A-02` |

## Working agreements (from the project brief)

1. Documentation and planning first; implementation is **module-by-module** (M1 → M5 → M13), each ending in a review gate (G1–G5, G13) and a documentation update.
2. UI screens are generated through the already-integrated **Stitch MCP + skills** (see UI_UX_GUIDELINES), not hand-designed, to save tokens.
3. A feature is marked complete **only** when implemented *and* its tests pass. `IMPLEMENTATION_PROGRESS.md` must always match reality.
4. Module 5 coding is **blocked until the four pre-coding proposals in [DIAGRAM_SPECIFICATION.md §6.0](DIAGRAM_SPECIFICATION.md) are approved** (approved `2026-12-09`). Module 13 coding is **blocked until `PROP-A..H` in [MODULE_13.md §2](modules/MODULE_13.md) are approved (`G13-approval`)**.
5. Credentials never enter documentation or git. See [SUPABASE_INTEGRATION.md](SUPABASE_INTEGRATION.md).
