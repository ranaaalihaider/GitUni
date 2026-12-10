/**
 * Single Source of Truth for GitUni Brand Logos (Light & Dark themes).
 *
 * To update the logo everywhere (header, sidebar, landing page, auth pages,
 * footer, AND browser tab favicon):
 *   1. Replace `apps/web/public/brand/logo-light.jpeg`
 *   2. Replace `apps/web/public/brand/logo-dark.jpeg`
 *   3. If you change the extension (e.g. `.jpeg` -> `.png` or `.svg`), update the two paths below.
 */
export const BRAND_ASSETS = {
  name: "GitUni",
  lightLogo: "/brand/logo-light.jpeg",
  darkLogo: "/brand/logo-dark.jpeg",
} as const;
