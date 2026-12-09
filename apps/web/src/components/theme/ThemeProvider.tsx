"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { DEFAULT_THEME_MODE, THEME_STORAGE_KEY, type GitUniThemeMode } from "@/config/theme.config";

interface ThemeContextValue {
  readonly theme: GitUniThemeMode;
  readonly setTheme: (mode: GitUniThemeMode) => void;
  readonly toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: DEFAULT_THEME_MODE,
  setTheme: () => {},
  toggleTheme: () => {},
});

function applyDomTheme(mode: GitUniThemeMode) {
  const root = document.documentElement;
  if (mode === "dark") root.classList.add("dark");
  else root.classList.remove("dark");
}

export function ThemeProvider({ children }: { readonly children: ReactNode }) {
  const [theme, setThemeState] = useState<GitUniThemeMode>(DEFAULT_THEME_MODE);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      const resolved: GitUniThemeMode = saved === "light" || saved === "dark" ? saved : DEFAULT_THEME_MODE;
      setThemeState(resolved);
      applyDomTheme(resolved);
    } catch {
      applyDomTheme(DEFAULT_THEME_MODE);
    }
  }, []);

  const setTheme = useCallback((mode: GitUniThemeMode) => {
    setThemeState(mode);
    applyDomTheme(mode);
    try { window.localStorage.setItem(THEME_STORAGE_KEY, mode); } catch { /* ignore storage errors */ }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useGitUniTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
