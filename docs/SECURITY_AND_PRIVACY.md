# 7. Security and Privacy Rules

**Contents:** [7.1 Principles](#71-principles) · [7.2 Passwords & sessions](#72-password-and-session-handling) · [7.3 OAuth scopes](#73-oauth-scopes-and-github-access) · [7.4 Token storage](#74-token-storage) · [7.5 Private repositories](#75-private-repository-handling) · [7.6 Errors & logs](#76-error-messages-and-logging) · [7.7 Roles & access control](#77-role-and-access-control-rules) · [7.8 Web hardening](#78-web-application-hardening) · [7.9 Secrets management](#79-secrets-management) · [7.10 SEC verification](#710-how-each-applicable-sec-requirement-is-verified) · [7.11 Administration security (Module 13)](#711-administration-security-rules-module-13)

## 7.1 Principles
1. **Deny by default:** RLS enabled and forced on every table; no policy ⇒ no access.
2. **Server decides:** the browser never receives GitHub tokens, the Supabase secret key or DB credentials; authorization never depends on client-supplied user ids or roles.
3. **Least privilege:** minimum OAuth scopes (LI-3); worker uses a dedicated DB role with only the grants it needs; graph-service reads under the caller's identity.
4. **No source at rest:** analyzed source is processed in a temp directory and deleted; only derived data is stored (RL-STORE-06).
5. **Fail closed:** exports and error builders use allow-lists; a failed scan blocks output.

## 7.2 Password and session handling

| ID | Rule | Verified by |
|---|---|---|
| SECR-01 | Passwords handled only by Supabase Auth (bcrypt); GitUni code never stores, logs or echoes them; min 10 chars, letter + digit, ≤ 72 bytes | code review + log-grep test TC-M1-I-14 |
| SECR-02 | Email verification required before protected access | TC-M1-E-02 |
| SECR-03 | Sign-in/up/reset rate-limited (RL-AUTH-07); generic failure messages (no enumeration) | TC-M1-I-05/06 |
| SECR-04 | Sessions: Supabase JWT access token (1 h) + rotating refresh token in cookies managed by `@supabase/ssr` (`Secure`, `SameSite=Lax`, `Path=/`); each server request verifies with `getUser()` | TC-M1-I-08 |
| SECR-05 | Expired, tampered, replaced-signature and revoked tokens ⇒ 401; sign-out revokes the session; "sign out everywhere" revokes all | TC-M1-I-09/10/11 (SEC-4) |
| SECR-06 | Password reset links single-use, ≤ 1 h; all other sessions revoked after reset | TC-M1-I-12 |
| SECR-07 | Disabled accounts rejected at proxy and by RLS | TC-M1-I-15 |
| SECR-08 | New-user trigger ignores any role/admin data in `user_metadata`; `user_roles` writable only by service role | TC-M1-I-16 |

## 7.3 OAuth scopes and GitHub access

| ID | Rule |
|---|---|
| SECR-09 | **No GitHub passwords are ever collected** (LI-3); all GitHub access is OAuth 2.0 authorization-code. |
| SECR-10 | Sign-in scope: `read:user user:email`. Connect scope default: `read:user` — enough for public repositories. |
| SECR-11 | Private access is a **separate, explicit, revocable** step requesting `repo` (the narrowest OAuth-App scope that can read private repos; GitHub OAuth Apps cannot request read-only private access). The consent screen states: "GitUni only reads code. GitHub's `repo` scope technically also allows write access. You can revoke it any time." OQ-02 records the GitHub-App alternative (fine-grained read-only) for the future. |
| SECR-12 | `state` and PKCE (where supported) validated on callback; callbacks without a valid session are rejected; redirect URIs fixed in the OAuth App; open redirects forbidden (`next` parameter limited to same-origin paths). |
| SECR-13 | GitHub account ↔ GitUni user mapping is 1:1 (`github_user_id` unique) to prevent account hijack by re-linking. |
| SECR-14 | Disconnect revokes the grant at GitHub and deletes the stored token (RL-GH-06). |

## 7.4 Token storage

| ID | Rule |
|---|---|
| SECR-15 | Token encrypted **before** it reaches the database (AES-256-GCM, random IV, key version); key in server env `GITHUB_TOKEN_ENC_KEY` (32 bytes, base64), not in the repo, rotated by re-encrypting rows (`token_key_version`). |
| SECR-16 | `access_token_enc` column privileges revoked from `anon` and `authenticated`; the table has no client-readable policy; clients use `github_connections_public`. |
| SECR-17 | Token decrypted only in the web server's route handlers and the worker; kept in memory for the duration of a request/job; never serialised to job rows, events, URLs, logs, error bodies, exports or Realtime payloads. |
| SECR-18 | Worker and web services run with distinct DB roles; the worker role cannot read `auth.*`. |
| SECR-19 | Canary test: a fake token string `ghp_CANARY…` is injected in every failure path of M2/M3/M4/M5; it must never appear in HTTP responses, DB rows readable by users, logs, or export files. |

## 7.5 Private repository handling

| ID | Rule |
|---|---|
| SECR-20 | A private repository can be imported only when `private_access_granted=true` **and** GitHub confirms the user's access; otherwise it is reported as "not found or no access" (no existence leak). |
| SECR-21 | `repositories.is_private` is copied into every snapshot; private-derived data is visible only to the owner (RLS) — never in public profiles (SEC-5 readiness for M10/M11). |
| SECR-22 | Source archive lives only in the worker temp directory for the job's duration; no backups, no logging of file contents; deleted in `finally` + sweeper. |
| SECR-23 | Source snippets (evidence) are fetched live with the owner's token, ≤ 80 lines, `Cache-Control: no-store`, never stored or exported. |
| SECR-24 | If access is revoked or the repo becomes inaccessible, existing derived snapshots stay visible to the owner (FR2.4 principle) but new snippet fetches fail with a clear message. |
| SECR-25 | Diagram and finding exports contain paths/names/metrics only, which are visible only to the authorized owner. |

## 7.6 Error messages and logging

| ID | Rule |
|---|---|
| SECR-26 | All user-facing errors come from a central catalogue `{ code, message }`; unknown exceptions return `INTERNAL_ERROR` + request id; no stack traces/SQL/paths. |
| SECR-27 | Redaction layer on all loggers (RL-SEC-01); structured logs include request id, user id (uuid), module, code — never bodies or headers. |
| SECR-28 | `failure_diagnostic` stores sanitized technical detail, not client-readable; admin views (Module 13) show only sanitized fields (ER-28): written by the worker sanitizer (RL-ADM-15) and re-scanned at read time (RL-ADM-17); see §7.11. |
| SECR-29 | Export builders use allow-listed fields and a final secret/source scan (RL-SEC-04). |

## 7.7 Role and access-control rules

Two independent dimensions: **profile category** (Student / Developer / Recruiter — SRS §2.1) and **administrative role** (`system_admin`). Category never restricts general features; it only affects leaderboard eligibility (Phase 1 stores the preference).

| Capability | Student | Developer | Recruiter | System Administrator |
|---|---|---|---|---|
| Register / sign in / profile edit | ✔ own | ✔ own | ✔ own | ✔ (same, plus admin role) |
| Connect GitHub, import, analyze, view own results, diagrams, comparisons, exports | ✔ | ✔ | ✔ | ✔ own data |
| University affiliation | ✔ | ✘ | ✘ | ✘ |
| Leaderboard participation preference | ✔ | ✔ | ✘ (rejected, ER-24) | ✘ |
| View **other users'** private profile or analyses | ✘ | ✘ | ✘ | ✘ (the admin sees only sanitized operational views — account status, job status, sanitized failure diagnostics — see §7.11; never profile content, analyses, source or tokens) |
| Public profile of others (only if made public) | ✔ | ✔ | ✔ | ✔ |
| Modify another user's profile | ✘ | ✘ | ✘ | ✘ (SEC-2); M13 enable/disable only via audited action |
| Assign admin role | ✘ | ✘ | ✘ | ✘ via app (SQL/service role only) |

Enforcement layers: (1) `proxy.ts` route gating, (2) server-side checks in route handlers, (3) RLS (authoritative), (4) DB `CHECK`s (Recruiter leaderboard, university only for students, category immutability).

## 7.8 Web application hardening

| ID | Rule |
|---|---|
| SECR-30 | HTTPS only (CI-1): HSTS, secure cookies; HTTP→HTTPS redirect in deployment. |
| SECR-31 | Security headers: `Content-Security-Policy` (default-src 'self'; script-src with nonce; connect-src limited to Supabase + self; img-src self + GitHub avatars; frame-ancestors 'none'), `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`. |
| SECR-32 | CSRF: state-changing routes require same-origin `Origin` check + `SameSite=Lax` cookies + JSON content type; OAuth flows use `state`. |
| SECR-33 | XSS: React escaping; user text rendered as plain text; no `dangerouslySetInnerHTML` (lint rule); SVG exports sanitised (labels XML-escaped); Mermaid labels escaped. |
| SECR-34 | SSRF: server fetches only `https://api.github.com` and GitHub archive hosts (allow-list); user-supplied URLs are parsed into owner/repo, never fetched directly. |
| SECR-35 | Input validation with Zod (web) and Pydantic (service) at every boundary; UUID-typed ids; file paths validated against the snapshot file list; JSON size limits. |
| SECR-36 | Archive handling: zip-slip protection, symlink skipping, byte caps (RL-SRC-03/04); analyzed code never executed (RL-SRC-05). |
| SECR-37 | Service-to-service: graph-service accepts (a) Supabase user JWTs verified against JWKS, or (b) worker calls with a rotating shared secret over the private Docker network; not exposed publicly. |
| SECR-38 | Dependency hygiene: `pnpm audit`/`pip-audit` + Dependabot weekly; lockfiles committed. |
| SECR-39 | Resource abuse: per-user quotas (M2-F26), request body limits, graph-service timeouts (60 s diagrams), worker per-job timeout (15 min). |

## 7.9 Secrets management

| Secret | Where | Never in |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `.env.local` (browser-safe by design; protected by RLS) | docs, commits |
| `SUPABASE_SECRET_KEY` (service role equivalent), `SUPABASE_DB_URL` | server env/secret store only | browser bundle, repo |
| `GITHUB_OAUTH_CLIENT_ID/SECRET` | server env; client id is public, secret is not | browser, repo |
| `GITHUB_TOKEN_ENC_KEY` | server env | DB, logs |
| `GRAPH_SERVICE_SHARED_SECRET` | server env | browser |

`.gitignore` excludes `.env*` (except `.env.example`). A pre-commit secret scan (gitleaks) is part of T-M0. **The Supabase publishable key supplied for this project is stored only in `.env.local`.**

## 7.10 How each applicable SEC requirement is verified

| SEC | Requirement (summary) | Verification | Pass criterion |
|---|---|---|---|
| SEC-1 | Deny unauthorized access to protected analysis records | pgTAP + API matrix: user A/B/anon/disabled × all snapshot tables, jobs, diagrams, exports, Storage objects (TC-M2-I-20, TC-M4-I-15, TC-M5-I-14) | 100 % denied |
| SEC-2 | Prevent modifying another user's private profile | RLS update attempts and API tampering with foreign ids (TC-M1-I-17/18) | 100 % denied |
| SEC-3 | No credentials/tokens in error messages and exported reports | Canary-token injection across failure paths + export scanner + log grep (TC-SEC-01…05) | 0 occurrences |
| SEC-4 | Reject invalid/expired sessions | Tampered/expired/revoked/wrong-audience JWTs against 5 representative endpoints (TC-M1-I-09..11) | 100 % rejected |
| SEC-5 | Private source not in public leaderboards/analytics | **Out of scope**; Phase 1 readiness test: no public view/RLS policy exposes snapshot tables (TC-SEC-06) | no public path |
| SEC-6 | Validate 100 % of import requests before analysis | Table-driven test of 40 inputs (valid, malformed URLs, private-without-access, non-Next, JS-only, too large, empty) (TC-M2-I-05…) and DB-level guard: job insert requires `validation_status='accepted'` | 100 % validated; 0 jobs for rejected |
| SEC-7 | Enforce visibility and leaderboard preferences | Public-profile output tests for each toggle combination; recruiter opt-in rejection (TC-M1-I-19/20) | 100 % |
| SEC-8 | AI assistant access control | **Out of scope** (M12) | — |


## 7.11 Administration security rules (Module 13)

Specification and threat model: [ADMIN_SPECIFICATION.md §13.14](ADMIN_SPECIFICATION.md). The System Administrator role (SRS Table 2.1) is the only privileged class; every rule below is verified by `TC-M13-*` / `TC-SEC-07..09`.

| ID | Rule | Verified by |
|---|---|---|
| SECR-40 | Admin authority is decided **server-side and by the database** (`is_admin()` = `system_admin` role ∧ active profile), per request, never from JWT claims, cookies, `user_metadata` or client input. | TC-M13-U-01, I-01 |
| SECR-41 | **No broadened RLS.** No policy grants administrators access to user tables; owner-only RLS (SEC-1) is unchanged. Admin reads/writes go through `admin_*` RPCs only. | TC-M13-I-02 |
| SECR-42 | `SECURITY DEFINER` hygiene: `SET search_path = ''`, schema-qualified names, no dynamic SQL from input (sort via `CASE`), `admin_assert()` first statement, `REVOKE ALL FROM PUBLIC, anon`, `GRANT EXECUTE TO authenticated`. | TC-M13-I-01, I-12 |
| SECR-43 | Admin DTOs are built from explicit allow-lists (no `SELECT *`, no row spreading); contract tests assert the exact key set. | TC-M13-I-03 |
| SECR-44 | Failure diagnostics are sanitized **at write time** (worker pipeline RL-ADM-15/16) and **re-scanned at read time** (guard RL-ADM-17); both fail closed. | TC-M13-U-04..06 |
| SECR-45 | Extension of SECR-19: canary `ghp_CANARY…` and a canary source block injected in every worker failure path must appear **0×** in `analysis_job_diagnostics`, `analysis_job_events`, admin RPC/API responses and logs. | TC-M13-I-14, TC-SEC-07 |
| SECR-46 | Admin mutations require same-origin `Origin`, JSON content type, `SameSite=Lax` session cookies; rate-limited (RL-ADM-22). | TC-M13-I-16 |
| SECR-47 | All admin strings (usernames, display names, repo labels, reasons, diagnostic fields) render as plain text; no `dangerouslySetInnerHTML`; CSP unchanged. | TC-SEC-05 (extended) |
| SECR-48 | Audit CSV export neutralises spreadsheet-formula prefixes and is itself audited. | TC-M13-U-07, I-18 |
| SECR-49 | `admin_audit_log` is append-only (update/delete/truncate blocked), has no client privileges, and is hash-chained with a verification function. | TC-M13-I-10 |
| SECR-50 | Per-admin rate limits on admin APIs, mutations and e-mail reveal. | TC-M13-I-16 |
| SECR-51 | **Lock-out/abuse prevention:** no self-action; accounts holding `system_admin` cannot be disabled via the app; the grant script refuses to remove the last active admin. | TC-M13-I-06, I-11 |
| SECR-52 | E-mail addresses are masked everywhere; reveal is explicit, rate-limited and audited each time; e-mail search never echoes the query. | TC-M13-I-04 |
| SECR-53 | Admin pages/APIs are `no-store`, `Vary: Cookie`, `noindex`; no admin data in public views (extends TC-SEC-06). | TC-M13-I-17 |
| SECR-54 | The Supabase **secret key** is used on the admin path **only** by `lib/supabase/auth-ban.ts` (`server-only`) for ban/unban; never for reading admin data. | code review + lint boundary test |
| SECR-55 | Denied admin access attempts (non-admin hitting `/api/admin/*`) are recorded in `auth_events` as `admin_access_denied` without bodies/headers. | TC-M13-I-01 |
| SECR-56 | `grant-admin.mjs` prints no secrets, requires a verified, active, profiled target and is the only way to manage roles; every role change is audited by trigger. | TC-M13-I-11 |
| SECR-57 | **Data minimisation:** administrators never receive profile free text (bio, skills, headline, location, website), avatar URLs, IP data, GitHub login/tokens, repository descriptions/URLs, analysis outputs or evidence snippets (RL-ADM-18). | TC-M13-I-03, TC-SEC-08 |
| SECR-58 | `admin_audit_log` and `analysis_job_diagnostics` are never members of the `supabase_realtime` publication. | TC-M13-I-02 |

**Capability matrix addendum (extends §7.7):** *System Administrator* — view account list/status ✔ (masked e-mail); enable/disable another non-admin account ✔ (audited, reason required); monitor all analysis jobs ✔ (operational fields only); inspect sanitized failure diagnostics ✔; view another user's profile content / analyses / source / tokens ✘; edit profiles ✘; delete accounts ✘; assign or revoke admin roles via app ✘ (SQL/script only); impersonate ✘.

**New SEC verification rows (extend §7.10):**

| SEC | Requirement (summary) | Verification | Pass criterion |
|---|---|---|---|
| SEC-1 (ext.) | Admin tooling must not weaken access control | TC-M13-I-01/02 matrix `{anon, userA, disabledUser, admin, disabledAdmin}` × every `admin_*` RPC + direct table access | only active admin succeeds; no new policies |
| SEC-3 (ext.) | No credentials/tokens/source in admin failure views | TC-M13-I-14, TC-SEC-07..09 | 0 canary occurrences |
