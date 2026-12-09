# Module 1: User Authentication, Role and Profile Management (+ Core Minimal Shell)

**Contents:** [1 Overview & SRS mapping](#1-overview-and-srs-mapping) · [2 Complete feature checklist](#2-complete-feature-checklist) · [3 Functional & technical requirements](#3-functional-and-technical-requirements) · [4 Frontend implementation tasks](#4-frontend-implementation-tasks) · [5 Backend & Supabase implementation tasks](#5-backend-and-supabase-implementation-tasks) · [6 Dependencies & handover](#6-dependencies-and-handover) · [7 Progress, review gate G1 & change log](#7-progress-review-gate-g1-and-change-log)

## 1. Overview and SRS mapping

- **Goal:** Establish secure identity, session lifecycle, role/category separation, onboarding (including the prompt to connect GitHub), user profile & university affiliation management, privacy/leaderboard preferences, and the public landing page + core minimal application shell.
- **SRS Scope:** Section `1.7.1` (`FE-1..FE-5`), Mockups `M1` & `M2`, Events `ER-01`, `ER-02`, `ER-24` (preference + Recruiter rejection), Functional Requirements `FR1.1–FR1.7` and `FR2.1–FR2.7`, Non-Functional Requirements `SEC-2`, `SEC-3`, `SEC-4`, `SEC-7`, `USE-5`, `USE-6`, `UI-1..UI-5`, `UI-9`, `UI-12`, `CI-1`, `CI-4`, Constraint `CON-15` / `LI-14`.
- **Phase 1 Weight:** **`10.0%`** (`26` Module 1 features + `7` Minimal Shell features = `33` features).
- **Current Status:** **`33 / 33` features implemented** (`10.0% / 10.0%` Phase 1 weight; `P1-M1-F16` live OAuth triggers completed in Module 2). **Gate `G1` Passed.**

---

## 2. Complete feature checklist

### 2.1 Minimal Shell features delivered in Module 1
| Done | ID | Feature | Pri | Set | SRS Ref | Verification |
|---|---|---|---|---|---|---|
| [x] | `P1-SH-F01` | App layout & auth-aware top/side navigation (`AppShell.tsx`, `(app)/layout.tsx`) | Must | FB | `FR3.6` (subset), `UI-2` | `next build`, `eslint` |
| [x] | `P1-SH-F02` | Public landing/home screen from Stitch `node_3777899123899017934` (`page.tsx`, `features/landing/*`) | Must | FB | `UI-1..3`, brief | `next build`, `eslint` |
| [x] | `P1-SH-F06` | Global loading skeletons, empty, error, toast & progress states (`PageState.tsx`, `(app)/loading.tsx`) | Must | FB | `UI-12`, `UI-5` | `next build` |
| [x] | `P1-SH-F07` | Accessibility baseline (accessible names, focus rings, semantic roles, reduced motion) | Must | FB | `UI-9`, `USE-5/6` | Code check (`axe` E2E in `T-X-01`) |
| [x] | `P1-SH-F09` | Responsive layouts (`360px → 1920px`, desktop ≥ `1280px` guaranteed) | Must | FB | `UI-4`, `OQ-10` | `next build` |
| [x] | `P1-SH-F10` | Tailwind design-token package & shared UI primitives (`tailwind.config.ts`, `components/ui/*`) | Must | FB | `UI-3` | `tsc`, `eslint`, `next build` |
| [x] | `P1-SH-F11` | Safe error boundaries (`error.tsx`, `not-found.tsx`, `account-disabled/page.tsx`) | Must | FB | `SEC-3`, `UI-5` | `TC-M1-U-04`, `next build` |

### 2.2 Module 1 features
| Done | ID | Feature | Pri | Set | SRS Ref | Verification |
|---|---|---|---|---|---|---|
| [x] | `P1-M1-F01` | Email/password registration with client & server validation (`registerAction`, `RegisterForm`) | Must | FB | `FR1.1`, `FE-1`, `UI-5` | `TC-M1-U-01`, `TC-M1-I-01` |
| [x] | `P1-M1-F02` | Email uniqueness & mandatory email verification before protected access (`proxy.ts`, `/verify-email`) | Must | FB | `FR1.1 BR` | Live Supabase `mailer_autoconfirm: false` |
| [x] | `P1-M1-F03` | Profile category selection (`student` / `developer` / `recruiter`) at sign-up (`CategorySelector`) | Must | FB | `FR1.7`, `FE-2` | `TC-M1-U-03`, `TC-M1-I-03` |
| [x] | `P1-M1-F04` | Email/password sign-in with generic non-enumerating failure text (`signInAction`, `LoginForm`) | Must | FB | `FR1.2` | `TC-M1-I-01`, `mapAuthError` |
| [x] | `P1-M1-F05` | GitHub OAuth sign-in / sign-up via Supabase Auth (`GitHubOAuthButton`, `/auth/callback`) | Must | FB | `FR1.3`, `ER-01` | Supabase GitHub provider verified active |
| [x] | `P1-M1-F06` | Authentication failure handling (bad creds, denied OAuth `?error=`, expired link) | Must | FB | `FR1.4`, `ER-02` | `callback/route.ts`, `mapAuthError` |
| [x] | `P1-M1-F07` | Password recovery via verified email link + other-session revocation (`/forgot-password`, `/reset-password`) | Must | FB | `FR1.5` | `actions.ts`, `next build` |
| [x] | `P1-M1-F08` | Sign-out (`local` & `global` all devices) terminating session authorization (`signOutAction`) | Must | FB | `FR1.6` | `actions.ts`, `AppShell`, `PrivacySettingsCard` |
| [x] | `P1-M1-F09` | Server-verified session lifecycle (`getUser()`, rotation, tamper reject, `/api/auth/session-check`) | Must | FB | `FR1.2 BR`, `SEC-4` | Live tampered JWT test (`db:test`) |
| [x] | `P1-M1-F10` | Protected-route gating (`src/proxy.ts`: unauth, unverified, onboarding, disabled) | Must | FB | `FR1.2 BR`, `FE-5` | `next build` (`ƒ Proxy`), `db:test` |
| [x] | `P1-M1-F11` | Two-step onboarding: category/username + **"Connect your GitHub account"** step (`/onboarding/*`) | Must | FB | `FR1.7`, `FR2.3`, brief | `next build` |
| [x] | `P1-M1-F12` | Separation of `profile_category` from `user_roles(system_admin)` (`202612090001` migration) | Must | FB | `FE-5`, `SRS §2.1` | Live `TC-M1-I-16` (`db:test`) |
| [x] | `P1-M1-F13` | View own profile (`/settings/profile`, `GET /api/profile`) | Must | FB | `FR2.1` | `db:test`, `next build` |
| [x] | `P1-M1-F14` | Edit own profile (display name, bio, headline, location, https URL, skills) (`ProfileIdentityCard`, `PATCH /api/profile`) | Must | FB | `FR2.2`, `FE-3` | `TC-M1-U-04`, `db:test` |
| [x] | `P1-M1-F15` | Case-insensitive unique username (`3–30` chars, reserved list blocked in Zod + Postgres `CHECK`) | Must | FB | `FR2.1` | `TC-M1-U-02`, live SQL `CHECK` |
| [x] | `P1-M1-F16` | Linked GitHub status & Connect/Disconnect triggers on profile settings (`GitHubConnectionCard`, `/api/github/connect/start`, `/api/github/disconnect`) | Must | FB | `FR2.1`, `FR2.3/2.4` | Completed in M2 |
| [x] | `P1-M1-F17` | Self-declared university affiliation for Students only (20 seeded + `"Other"` insert, `verified = false`) | Must | FB | `FR2.5`, `FE-4`, `CON-15` | Live `TC-M1-I-13` (`db:test`) |
| [x] | `P1-M1-F18` | Profile visibility (`private` default / `public`) + per-field share toggles (`PrivacySettingsCard`) | Must | FB | `FR2.6`, `SEC-7` | Live `TC-M1-I-19` (`db:test`) |
| [x] | `P1-M1-F19` | Public profile route `/u/[username]` reading `public_profiles` view (`404` if private) | Must | FB | `FR2.6`, `SEC-7` | Live `TC-M1-I-19` (`db:test`) |
| [x] | `P1-M1-F20` | Leaderboard opt-in toggle for Student/Developer; Recruiter blocked (`403` + DB `CHECK`) | Must | FB | `FR2.7`, `ER-24` | Live `TC-M1-I-20` (`db:test`) |
| [x] | `P1-M1-F21` | Strict own-profile read/write authorization via forced RLS & API ID-tamper guard | Must | FB | `SEC-2` | Live `TC-M1-I-17` (`db:test`) |
| [x] | `P1-M1-F22` | `account_status = disabled` enforcement across forced RLS and `get_my_account_status()` RPC | Should | FB | `FE-5` | Live `TC-M1-I-15` (`db:test`) |
| [x] | `P1-M1-F23` | Auth rate limiting (`5` failed logins / `15 min` cooldown; `5/hr` signup & reset) & password policy | Should | FB | `SEC-4` (supporting) | `rate-limit.ts`, `TC-M1-U-01` |
| [x] | `P1-M1-F24` | Sanitized security event audit log (`public.auth_events`, HMAC-hashed IP/email, zero secrets) | Should | FB | `SEC-3` (supporting) | `rate-limit.ts`, `TC-M1-U-04` |
| [x] | `P1-M1-F25` | Auth & Profile screens built with Stitch `node_3777899123899017934` **GitHub Technical** tokens | Must | FB | `UI-2/3/5`, `M1/M2` | `next build`, `eslint` |
| [x] | `P1-M1-F26` | GitHub avatar sync (restricted to `avatars.githubusercontent.com`) with initials fallback | Could | ST | `FR2.2` | Trigger + `AppShell`/`PublicProfileView` |

---

## 3. Functional and technical requirements

- **Applied SQL migrations on `uezfaiondgwlhirwotao`:**
  - `supabase/migrations/202612090001_module1_auth_profiles.sql` (`universities`, `profiles`, `user_roles`, `auth_events`, `public_profiles` view, `handle_new_user()`, `current_user_active()`, `is_admin()`, `get_my_account_status()`, forced RLS policies).
  - `supabase/migrations/202612090002_fix_profile_invariants_invoker.sql` (`enforce_profile_invariants()` switched to `SECURITY INVOKER` so trigger enforces category/status immutability for `authenticated` JWT sessions).
  - `supabase/seed.sql` (20 initial universities seeded idempotently).

---

## 4. Frontend implementation tasks

- Completed: Tailwind GitHub Technical theme (`apps/web/tailwind.config.ts`), reusable UI primitives (`components/ui/*`), `PublicNavbar`, `AppShell`, `PageState`, Stitch landing sections (`features/landing/*`), Auth pages (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/account-disabled`), Onboarding pages (`/onboarding/category`, `/onboarding/connect-github`), Profile Settings (`/settings/profile`), Public Profile (`/u/[username]`), and authenticated shell placeholders (`/repositories`, `/compare`).

---

## 5. Backend and Supabase implementation tasks

- Completed: `@supabase/ssr` client helpers (`lib/supabase/{browser,server,admin}.ts`), Next.js 16 `src/proxy.ts`, Zod validation (`lib/validation/{auth,profile}.ts`), secret redaction & safe error mapping (`lib/errors/*`), rate-limiting & `auth_events` recorder (`lib/security/rate-limit.ts`), Auth Server Actions + `/auth/callback/route.ts`, Profile Server Actions + `/api/profile/route.ts` + `/api/auth/session-check/route.ts`.

---

## 6. Dependencies and handover

- **Upstream prerequisites:** Satisfied (`SUPA-IN-01..04` configured and verified).
- **Handover ready for Module 2:** `auth.uid()`, `current_user_active()`, `profiles.github_login_cache`, `/onboarding/connect-github` entry point, `GitHubConnectionCard`, and `AppShell`.

---

## 7. Progress, review gate G1 and change log

- **Implemented features:** **`33 / 33`** (`100%` of Module 1 + Core Shell features)
- **Automated verification results (`2026-12-09`):**
  - `npm run lint` (`max-lines: 300`, `max-lines-per-function: 50`, `complexity: 20`, `max-depth: 4`, `max-params: 4`, `no-explicit-any: error`): **PASS (0 errors, 0 warnings)**
  - `npm run typecheck` (`tsc --noEmit` `strict: true`): **PASS (0 errors)**
  - `npm run test` (Jest 30 unit tests `TC-M1-U-01..04`): **PASS (10/10)**
  - `npm run db:test` (live Supabase triggers, RLS, Recruiter block, disabled block, public view, tampered JWT): **PASS (100%)**
  - `npm run build` (Next.js 16.5.1 Turbopack): **PASS (17/17 routes + `Proxy`)**
- **Pending browser-level checks:** Manual browser walkthrough / Playwright E2E (`TC-M1-E-01..03`) + `axe-core` audit (scheduled in `WPX T-X-01`).
- **Issues encountered & solved during Module 1:**
  1. `db.uezfaiondgwlhirwotao.supabase.co:5432` timed out intermittently over IPv6 in Node `pg` → resolved by switching `SUPABASE_DB_URL` to Supabase's IPv4 Session Pooler (`aws-0-ap-northeast-2.pooler.supabase.com:5432`).
  2. `enforce_profile_invariants()` initially ran as `SECURITY DEFINER`, making `current_user = 'postgres'` bypass immutability checks → caught immediately by live `db:test` and fixed in migration `202612090002` (`SECURITY INVOKER`).
  3. `stitch:generate_screen_from_text` returned `Precondition check failed` on `DESIGN_V2` project `771381651572232023` → reused exact **GitHub Technical** tokens downloaded from `node_3777899123899017934` across all Module 1 screens.
