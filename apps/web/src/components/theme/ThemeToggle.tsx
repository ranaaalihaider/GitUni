"use client";

import { Moon, Sun } from "lucide-react";
import { useGitUniTheme } from "./ThemeProvider";

export function ThemeToggle() {
  const { theme, toggleTheme } = useGitUniTheme();
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={isDark ? "Switch to Light Mode (Linen & Navy)" : "Switch to Dark Mode (Carbon & Lime)"}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded border border-outline-variant/60 bg-header-subtle text-on-header font-label text-label-sm hover:border-header-active hover:text-header-active transition-colors duration-state-change"
    >
      {isDark ? (
        <>
          <Sun className="w-3.5 h-3.5 text-header-active" aria-hidden="true" />
          <span className="hidden sm:inline">Light</span>
        </>
      ) : (
        <>
          <Moon className="w-3.5 h-3.5 text-header-active" aria-hidden="true" />
          <span className="hidden sm:inline">Dark</span>
        </>
      )}
    </button>
  );
}
