import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { applyTheme } from "./apply-theme";
import { resolveTheme } from "./resolve-theme";
import { DARK_COLOR_SCHEME_QUERY } from "./theme.constants";
import type { ResolvedTheme, ThemePreference } from "./theme.types";
import { readThemePreference, writeThemePreference } from "./theme-storage";

function subscribeToSystemTheme(onChange: () => void): () => void {
  const mediaQuery = window.matchMedia(DARK_COLOR_SCHEME_QUERY);
  mediaQuery.addEventListener("change", onChange);
  return () => {
    mediaQuery.removeEventListener("change", onChange);
  };
}

export function doesSystemPreferDark(): boolean {
  return window.matchMedia(DARK_COLOR_SCHEME_QUERY).matches;
}

interface UseThemeResult {
  readonly preference: ThemePreference;
  readonly resolvedTheme: ResolvedTheme;
  readonly setPreference: (preference: ThemePreference) => void;
}

export function useTheme(): UseThemeResult {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => readThemePreference());
  const isSystemDark = useSyncExternalStore(subscribeToSystemTheme, doesSystemPreferDark);
  const resolvedTheme = resolveTheme(preference, isSystemDark);

  useEffect(() => {
    applyTheme(resolvedTheme);
  }, [resolvedTheme]);

  const setPreference = useCallback((nextPreference: ThemePreference) => {
    setPreferenceState(nextPreference);
    writeThemePreference(nextPreference);
  }, []);

  return { preference, resolvedTheme, setPreference };
}
