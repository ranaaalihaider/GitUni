/**
 * Generic TypeScript reference for GitUni's Light ("Linen & Navy") and Dark ("Carbon & Lime")
 * color palettes. CSS custom properties live in `apps/web/src/styles/theme-tokens.css`.
 */

export type GitUniThemeMode = "light" | "dark";

export const THEME_STORAGE_KEY = "gituni-theme";
export const DEFAULT_THEME_MODE: GitUniThemeMode = "dark";

export interface GitUniPalette {
  readonly name: string;
  readonly surface: string;
  readonly card: string;
  readonly cardHover: string;
  readonly text: string;
  readonly muted: string;
  readonly primary: string;
  readonly onPrimary: string;
  readonly accent: string;
  readonly border: string;
  readonly success: string;
  readonly warning: string;
  readonly error: string;
}

export const GITUNI_THEME_PALETTES: Readonly<Record<GitUniThemeMode, GitUniPalette>> = {
  light: {
    name: "Linen & Navy",
    surface: "#F1ECE3",
    card: "#FAF7F2",
    cardHover: "#E5DDD0",
    text: "#14213D",
    muted: "#334155",
    primary: "#14213D",
    onPrimary: "#FAF7F2",
    accent: "#FFB020",
    border: "#CFC5B4",
    success: "#059669",
    warning: "#E59A00",
    error: "#E11D48",
  },
  dark: {
    name: "Carbon & Lime",
    surface: "#050505",
    card: "#0D0D0E",
    cardHover: "#141416",
    text: "#FFFFFF",
    muted: "#8E8E93",
    primary: "#C8F03C",
    onPrimary: "#050505",
    accent: "#DBFF67",
    border: "#222226",
    success: "#34D399",
    warning: "#FBBF24",
    error: "#FF3B5C",
  },
};
