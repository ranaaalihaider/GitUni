/**
 * Single Source of Truth for GitUni Brand Logos (Light & Dark themes).
 *
 * Replace the files in `apps/web/public/brand/` to update the logo everywhere
 * (sidebar, top header, landing page, auth pages, footer, and browser tab favicon):
 *   - `mark-light.png`  — Transparent symbol-only PNG for Light theme surfaces
 *   - `mark-dark.png`   — Transparent symbol-only PNG for Dark theme & dark sidebar
 *   - `logo-light.jpeg` — Full Light lockup (symbol + wordmark)
 *   - `logo-dark.jpeg`  — Full Dark lockup (symbol + wordmark)
 */
export const BRAND_ASSETS = {
  name: "GitUni",
  lightLogo: "/brand/mark-light.png",
  darkLogo: "/brand/mark-dark.png",
  lightFull: "/brand/logo-light.jpeg",
  darkFull: "/brand/logo-dark.jpeg",
} as const;
