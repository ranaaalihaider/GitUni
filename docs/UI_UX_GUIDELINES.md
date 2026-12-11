# UI/UX Guidelines and Stitch Design System

**Contents:** [1 Visual direction & Stitch reference](#1-visual-direction-and-stitch-reference) · [2 Token-saving Stitch MCP workflow](#2-token-saving-stitch-mcp-workflow) · [3 Design tokens](#3-design-tokens-github-technical) · [4 Core component rules](#4-core-component-rules) · [5 Phase 1 screen inventory](#5-phase-1-screen-inventory) · [6 Responsive layout & viewport rules](#6-responsive-layout-and-viewport-rules) · [7 Accessibility, status & feedback rules](#7-accessibility-status-and-feedback-rules)

## 1. Visual direction and Stitch reference

- **Primary visual reference:** Google Stitch project `projects/771381651572232023`, screen `node_3777899123899017934` (**"GitUni Home (GitHub Technical)"**).
- **Local extracted snapshot:** [docs/design/stitch/home-github-technical.html](design/stitch/home-github-technical.html) (`1440 × 2449` desktop reference).
- **Design aesthetic:** **GitHub Technical Precision** — crisp `#FFFFFF` foreground cards over a `#F6F8FA` neutral canvas, `1px` `#D0D7DE` hairline borders instead of heavy drop shadows, GitHub green (`#1A7F37`) for primary "Analyze" / success actions, technical blue (`#0969DA`) for active navigation, focus rings, and links, paired with `Inter` UI typography and `JetBrains Mono` for all code paths, URLs, commit SHAs, and numeric metrics (`OQ-11`).
- **Voice & copy:** Direct, factual, sentence-case headings and buttons (`"Sign in with GitHub"`, `"Analyze repository"`, `"Enable private repositories"`). Never blur measured metrics with heuristic estimates (`UI-10`).

---

## 2. Token-saving Stitch MCP workflow

To conserve LLM context and generation tokens while maintaining 100% visual consistency across Modules 1–5, **new screens must not be hand-authored from scratch in chat**. Follow this mandatory Stitch pipeline:

| Step | Tool / Skill | Action |
|---|---|---|
| **1. Prompt prep** | `enhance-prompt` skill | Turn the target screen's functional requirements (from `FEATURE_REQUIREMENTS.md` and SRS Table 2.2 mockup `M1–M6`) into a concise Stitch prompt anchored to the **GitHub Technical** token set. |
| **2. Screen generation / edit** | `stitch` MCP (`generate_screen_from_text`, `edit_screens`) + `stitch::generate-design` skill | Generate or refine the screen inside Stitch project `771381651572232023` (`DESKTOP`, `1440px` width) so Stitch renders the complete layout and Tailwind markup server-side. |
| **3. Theme alignment** | `stitch` MCP (`apply_design_system`) + `stitch::manage-design-system` skill | Ensure every generated screen uses the exact **GitHub Technical** palette, `Inter` + `JetBrains Mono` fonts, and `6px`/`8px`/`12px` radii. |
| **4. HTML retrieval** | `stitch` MCP (`get_screen` → `download_file`) | Download the generated screen HTML into `docs/design/stitch/<screen-slug>.html` as the canonical visual artifact. |
| **5. Modular React conversion** | `stitch::react-components` + `shadcn-ui` skills | Decompose the downloaded Stitch HTML into typed, accessible Next.js 16 + React 19 components under `apps/web/features/*` and `apps/web/components/ui/*`, wiring real Supabase/API state and Radix keyboard primitives. |

---

## 3. Design tokens (GitHub Technical)

Extracted verbatim from `node_3777899123899017934` ([home-github-technical.html](design/stitch/home-github-technical.html)):

### 3.1 Color tokens
| Token | Hex | Usage |
|---|---|---|
| `primary` / `on-primary` | `#1A7F37` / `#FFFFFF` | Primary CTA buttons (`Analyze repository`), positive verification actions |
| `primary-container` / `on-primary-container` | `#DAFBE1` / `#116329` | Completed job pills, clean metric badges |
| `secondary` / `on-secondary` | `#0969DA` / `#FFFFFF` | Active tab indicator, focus rings, interactive links, processing states |
| `secondary-container` / `on-secondary-container` | `#DDF4FF` / `#0550AE` | Technical callout pills, info banners, selected row highlights |
| `surface` / `surface-container-low` | `#F6F8FA` | Page background canvas, input backgrounds |
| `surface-container-lowest` | `#FFFFFF` | Sticky navbar, cards, tables, graph canvas background, modals |
| `surface-container` / `surface-container-high` | `#EFF2F5` / `#E6EAEF` | Table headers, secondary button backgrounds, hover fills |
| `on-surface` / `on-surface-variant` | `#1F2328` / `#59636E` | Primary body/heading ink (`15.8:1` contrast) and secondary metadata ink (`5.9:1` contrast) |
| `outline` / `outline-variant` | `#6E7781` / `#D0D7DE` | Muted icons/borders (`outline`) and standard `1px` card/divider hairlines (`outline-variant`) |
| `inverse-surface` / `inverse-on-surface` | `#1F2328` / `#F6F8FA` | `"Sign in with GitHub"` button, dark tooltips, logo badge |
| `success` / `success-container` / `on-success-container` | `#1A7F37` / `#DAFBE1` / `#116329` | `completed` job status, MI `20–100`, diff `added` |
| `warning` / `warning-container` / `on-warning-container` | `#9A6700` / `#FFF8C5` / `#6F4700` | MI `10–19`, `medium` findings, `estimated` / `too_small` banners, rate-limit notices |
| `error` / `error-container` / `on-error-container` | `#CF222E` / `#FFEBE9` / `#82071E` | `failed` job status, MI `0–9`, `high`/`critical` violations, circular dependencies, diff `removed` |

Light mode is the Phase 1 standard (`darkMode: 'class'` reserved in Tailwind config without exposing an unfinished dark toggle).

### 3.2 Typography scale
- **UI font:** `Inter` (`400`, `500`, `600`, `700`).
- **Monospace font:** `JetBrains Mono` (`400`, `500`, `600`) — mandatory for file paths, repo `owner/name`, branch names, 7/40-char commit SHAs, code snippets, and metric cells (`font-variant-numeric: tabular-nums`).

| Token | Font | Size / Line-height | Weight | Tracking | Typical element |
|---|---|---|---|---|---|
| `display-lg` / `display-lg-mobile` | Inter | `48px / 56px` (`32px / 40px` mobile) | 700 | `-1.2px` (`-0.6px`) | Landing page hero H1 |
| `headline-lg` / `headline-md` | Inter | `32px / 40px` · `22px / 30px` | 700 · 600 | `-0.6px` · `-0.3px` | Page headings, section headers |
| `title-lg` / `title-md` | Inter | `18px / 26px` · `15px / 22px` | 600 | `-0.2px` · `-0.1px` | Navbar brand, card titles, drawer headers |
| `body-lg` / `body-md` / `body-sm` | Inter | `17px / 26px` · `14px / 22px` · `12px / 18px` | 400 | `0px` | Hero copy, standard UI copy, helper hints |
| `label-lg` / `label-md` | Inter | `14px / 20px` · `12px / 16px` | 500 | `0px` | Buttons, tabs, form labels, status pills |
| `mono-lg` / `mono-md` / `mono-sm` | JetBrains Mono | `20px / 28px` · `13px / 20px` · `12px / 16px` | 600 · 500 · 500 | `-0.2px` · `0px` · `0px` | Hero KPI numbers, URL/path inputs, commit badges |

### 3.3 Spacing, radii, elevation & motion
- **Container & grid:** `max-w-[1280px]` centered container for marketing and standard pages; full-bleed split workspace (`sidebar 240px + fluid canvas + inspector 360px`) for Graph and Diagrams pages. Gaps: `4px` (`xs`), `8px` (`sm`), `16px` (`md`), `24px` (`lg`), `32px` (`xl`), `72px` (`section`).
- **Border radius:** `6px` (`DEFAULT` / `sm`) for buttons, inputs, code pills; `8px` (`md`) for dropdowns/drawers; `12px` (`lg`) for cards and panels; `9999px` (`full`) for status badges.
- **Elevation:** Flat `1px solid #D0D7DE` borders; sticky headers and floating graph toolbars add `shadow-sm` (`0 1px 2px rgba(31,35,40,0.06)`).
- **Motion:** `120ms ease-out` on hover/focus transitions; skeleton shimmer for async loads (`UI-12`), zero bounce/looping animations; respect `prefers-reduced-motion`.

---

## 4. Core component rules

1. **Top Navbar & Minimal Shell (`SH-F01`):**
   - Public view: GitUni node-graph SVG mark + brand title, quick jump links, `"Sign in"` and `"Sign in with GitHub"` (`bg-inverse-surface`).
   - Authenticated shell (`UI-2`): Sticky `64px` top bar (brand, **Repository + Snapshot selector** per `UI-11`, active job indicator, user avatar menu) + collapsible left navigation (`Repositories`, `Compare`, `Settings`). No unbuilt Phase 2 items (Leaderboards, AI Assistant, Reports) appear as clickable dead links; if shown for context, they are omitted from authenticated nav in Phase 1. The **Admin** item (Module 13) is rendered only for users that pass `is_admin()`; admin screens carry a persistent amber **ADMIN** ribbon.
2. **Status Badges (`UI-6`):**
   - `pending`: neutral pill (`bg-surface-container text-on-surface-variant`, clock icon).
   - `processing`: blue pill (`bg-secondary-container text-on-secondary-container`, subtle pulse dot + stage label e.g. `Parsing 142/210`).
   - `completed`: green pill (`bg-success-container text-on-success-container`, check icon).
   - `failed`: red pill (`bg-error-container text-on-error-container`, alert icon + `"Retriable"` tag when `is_retriable=true`).
3. **Epistemic Distinction Badges (`UI-10`):**
   - Measured static facts show plain numeric/verified styling.
   - Heuristic findings/edges (`MIXED_HANDLER`, `layer_confidence < 0.60`, `rewrites()` API match, SQALE debt ratio, folder cohesion) always display an explicit **`≈ Estimated`** or **`Proxy`** pill with a tooltip explaining the rule.
   - Phase 1 authenticated views **never** display fabricated GNN `Weak / Average / Good` badges (`DEP-07`).
4. **Interactive Graph & Diagram Workspace (`UI-8`):**
   - Left toolbar: Diagram Type selector (`DG-01..12`, showing availability badge/reason), Detail Level segmented control (`Folder` / `Module` / `File`), Color Mode (`Layer` / `Risk` / `Role`), Filter drawer trigger, Search box (`/`).
   - Bottom-left floating overlay: Always-visible collapsible **Legend** (`M5-F22`) + active truncation/filter banner (`"Showing 150 of 412 files, grouped by folder"`).
   - Bottom-right controls: Zoom in (`+`), Zoom out (`-`), Fit (`0`), Export menu (`SVG`, `PNG`, `Mermaid`, `DOT`).
   - Right drawer (`360px`): **Node Inspector** / **Edge Inspector** (`M4-F52/53`) with live ≤ 80-line source snippet modal (`M3-F38`).

---

## 5. Phase 1 screen inventory

| Screen ID | Route | SRS Mockup | Module | Generation source |
|---|---|---|---|---|
| `SCR-01` | `/` | Landing | `SH-F02` | Existing Stitch `node_3777899123899017934` ([home-github-technical.html](design/stitch/home-github-technical.html)) |
| `SCR-02` | `/login`, `/register`, `/forgot-password`, `/reset-password` | `M1` | `M1-F25` | Stitch MCP generation (`T-M1-11`) |
| `SCR-03` | `/onboarding/category`, `/onboarding/connect-github` | `M1` / `M2` | `M1-F11` | Stitch MCP generation (`T-M1-11`) |
| `SCR-04` | `/settings/profile`, `/settings/connections`, `/u/[username]` | `M2` | `M1-F25`, `M2-F31` | Stitch MCP generation (`T-M1-11`, `T-M2-11`) |
| `SCR-05` | `/repositories` (list + import modal: URL tab & accessible-repos tab + private-access consent modal) | `M3` (subset), `M4` | `SH-F03`, `M2-F31` | Stitch MCP generation (`T-M2-11`) |
| `SCR-06` | `/repositories/[id]` (branch/commit picker, job history, reanalyze, two-commit selector, archive/delete) | `M4` | `M2-F20..23`, `M2-F31` | Stitch MCP generation (`T-M2-11`) |
| `SCR-07` | `/analyses/[id]/metrics` & `/analyses/[id]/findings` (+ file drawer & live source evidence modal) | `M5` | `SH-F04/05`, `M3-F41` | Stitch MCP generation (`T-M3-16`) |
| `SCR-08` | `/analyses/[id]/graph` & `/analyses/[id]/diagrams` (canvas, filters, legend, node/edge inspector, export) | `M6` | `M4-F51..53`, `M5-F16..33` | Stitch MCP generation (`T-M4-16`, `T-M5-06`) |
| `SCR-09` | `/compare/[id]` (two-commit comparison summary + diff diagram overlay) | `M6` / `M10` (diff subset) | `M5-F34..37` | Stitch MCP generation (`T-M5-10`) |
| `SCR-10` | `/admin/**` shell (ADMIN ribbon, tabs Overview · Users · Jobs · Audit log) | — | `M13-F03` | Stitch MCP generation (`T-M13-06`) |
| `SCR-11` | `/admin` overview (user KPIs, queue health, latest failures, last audit rows) | — | `M13-F04` | Stitch MCP generation (`T-M13-12`) |
| `SCR-12` | `/admin/users` (stats strip, filters, table, detail drawer, enable/disable modal) | — | `M13-F06..F18` | Stitch MCP generation (`T-M13-07/08`) |
| `SCR-13` | `/admin/jobs` (health banner, filters, live table) | — | `M13-F24..F30` | Stitch MCP generation (`T-M13-09`) |
| `SCR-14` | `/admin/jobs/[id]` (timeline, stage timings, sanitized diagnostic card) | — | `M13-F31..F35` | Stitch MCP generation (`T-M13-10`) |
| `SCR-15` | `/admin/audit` (filters, expandable rows, verify chain, CSV export) | — | `M13-F19..F23` | Stitch MCP generation (`T-M13-11`) |

---

## 6. Responsive layout and viewport rules

| Breakpoint | Width | Layout behaviour (`UI-4` + `OQ-10`) |
|---|---|---|
| **Desktop (primary target)** | `≥ 1280px` | Full 3-pane workspace on Graph/Diagrams (nav rail + canvas + docked inspector); full multi-column metric tables (`UI-4`). |
| **Laptop** | `1024px – 1279px` | Left nav collapses to `56px` icon rail; Node/Edge Inspector opens as a slide-over sheet over the canvas edge. |
| **Tablet** | `768px – 1023px` | Top-bar drawer navigation; metric tables keep horizontal scroll with sticky `path` column; touch pinch-zoom canvas. |
| **Mobile** | `360px – 767px` | Single-column cards for auth, profile, repo import, job status, and summary metrics; Graph/Diagrams show a compact touch viewer with a `"Best experienced on desktop ≥ 1024px"` notice and full searchable node/violation list fallback. |

---

## 7. Accessibility, status and feedback rules

- **Contrast & non-colour cues:** All text meets WCAG 2.1 AA (`≥ 4.5:1`); graph violations, cycles, and comparison statuses (`✚` added, `✖` removed, `✎` modified, dashed dead files, `G` god badge, `★` hub badge) never rely on colour alone (`DIAGRAM_SPECIFICATION §6.6–6.7`).
- **Accessible names (`USE-5`, `UI-9`):** 100% of icon buttons, inputs, tabs, filters, and graph toolbar controls carry explicit `<label>` or `aria-label` attributes (verified by automated `axe-core` tests).
- **Keyboard navigation (`USE-6`, `UI-9`):** Full `Tab` / `Shift+Tab` focus ring (`2px solid #0969DA`, `2px` offset), `/` to focus search, `+`/`-`/`0` for canvas zoom/fit, arrow keys to step across connected nodes when a node is selected, `Enter` to open inspector, `Esc` to close modals/clear focus.
- **Validation & async states (`UI-5`, `UI-12`, `USE-3`):** Inline field validation fires on blur/submit with actionable remedies (e.g., `"Enter a GitHub repository URL like https://github.com/owner/name"`). Every async mutation disables duplicate clicks and displays a spinner or progress bar; empty, `unavailable`, `needs_input`, and `failed` states each have dedicated non-ambiguous cards.
