import { DEFAULT_THEME_PREFERENCE } from "./theme.constants";
import type { ResolvedTheme, ThemePreference } from "./theme.types";

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === "system" || value === "light" || value === "dark";
}

/** Falls back to the default for any stored value that is not a known preference. */
export function parseThemePreference(value: unknown): ThemePreference {
  return isThemePreference(value) ? value : DEFAULT_THEME_PREFERENCE;
}

export function resolveTheme(
  preference: ThemePreference,
  doesSystemPreferDark: boolean,
): ResolvedTheme {
  if (preference === "system") {
    return doesSystemPreferDark ? "dark" : "light";
  }
  return preference;
}
