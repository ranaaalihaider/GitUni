/**
 * Single Source of Truth for GitUni Brand Logos (Light & Dark themes).
 *
 * To update the logo everywhere (header, sidebar, landing page, auth pages,
 * footer, AND browser tab favicon):
 *   1. Replace `apps/web/public/brand/logo-light.svg` (or `.png`)
 *   2. Replace `apps/web/public/brand/logo-dark.svg` (or `.png`)
 *   3. If you change the extension (e.g. `.svg` -> `.png`), update the two paths below.
 */
export const BRAND_ASSETS = {
  name: "GitUni",
  lightLogo: "/brand/logo-light.svg",
  darkLogo: "/brand/logo-dark.svg",
} as const;
