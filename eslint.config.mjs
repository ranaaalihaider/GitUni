import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * Architecture boundaries for apps/web (dependency direction, enforced at lint time):
 *
 *   app/ (routes, API handlers)  ->  features/ (UI per domain)  ->  components/ (shared UI)  ->  lib/ (business + data)
 *
 *  - lib/**         never imports features/, app/ or components/   (domain + data layer is UI-agnostic)
 *  - components/**  never imports features/ or app/                (shared UI stays generic)
 *  - features/<X>   never imports another feature or app/          (cross-feature sharing goes via components/ or lib/)
 *                   exception: features/explore is the public-page COMPOSITION feature and may assemble other features
 *  - app/api/**     never talks to Supabase directly (no @/lib/supabase/*); handlers call lib/**\/service modules
 *                   (explicit auth-flow exceptions are listed below)
 */
const webSrc = path.join(path.dirname(fileURLToPath(import.meta.url)), "apps/web/src");
const featureNames = fs.readdirSync(path.join(webSrc, "features"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const COMPOSITION_FEATURES = new Set(["explore"]);

const boundary = (patterns) => ({ "no-restricted-imports": ["error", { patterns }] });
const ban = (groups, message) => ({ group: groups, message });

const boundaryConfigs = [
  {
    files: ["apps/web/src/lib/**/*.{ts,tsx}"],
    rules: boundary([ban(["@/features/*", "@/app/*", "@/components/*"], "lib/ is the UI-agnostic domain/data layer and must not import features/, app/ or components/.")]),
  },
  {
    files: ["apps/web/src/components/**/*.{ts,tsx}"],
    rules: boundary([ban(["@/features/*", "@/app/*"], "components/ is shared UI and must not import features/ or app/.")]),
  },
  ...featureNames.map((name) => ({
    files: [`apps/web/src/features/${name}/**/*.{ts,tsx}`],
    rules: boundary([
      ban(["@/app/*"], "features/ must not import from app/."),
      ...(COMPOSITION_FEATURES.has(name)
        ? []
        : [ban(featureNames.filter((other) => other !== name).flatMap((other) => [`@/features/${other}`, `@/features/${other}/*`]), "Features must not import each other; move shared code to components/shared or lib/.")]),
    ]),
  })),
  {
    files: ["apps/web/src/app/api/**/route.ts"],
    ignores: ["apps/web/src/app/api/github/callback/route.ts", "apps/web/src/app/api/github/connect/start/route.ts", "apps/web/src/app/api/github/disconnect/route.ts", "apps/web/src/app/api/github/repos/route.ts"],
    rules: boundary([ban(["@/lib/supabase/*"], "API handlers must call a lib/**/service module instead of using Supabase clients directly.")]),
  },
];

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/.next/**",
      "**/dist/**",
      "**/coverage/**",
      "docs/**",
      "supabase/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      complexity: ["error", 20],
      "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }],
      "max-lines-per-function": ["error", { max: 50, skipBlankLines: true, skipComments: true }],
      "max-depth": ["error", 4],
      "max-params": ["error", 4],
      "max-nested-callbacks": ["error", 10],
    },
  },
  {
    files: ["**/*.test.{ts,tsx}", "**/__tests__/**/*.{ts,tsx}"],
    rules: {
      "max-lines-per-function": "off",
      "max-lines": "off",
    },
  },
  ...boundaryConfigs,
);
