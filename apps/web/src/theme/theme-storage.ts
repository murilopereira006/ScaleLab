import { DEFAULT_THEME_PREFERENCE, THEME_STORAGE_KEY } from "./theme.constants";
import { parseThemePreference } from "./resolve-theme";
import type { ThemePreference } from "./theme.types";

/**
 * Storage can be unavailable (private browsing, blocked cookies). The theme is a
 * convenience, so reading falls back to the default and writing is best effort.
 */
export function readThemePreference(storage: Storage = window.localStorage): ThemePreference {
  try {
    return parseThemePreference(storage.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME_PREFERENCE;
  }
}

/** Returns whether the preference was persisted. */
export function writeThemePreference(
  preference: ThemePreference,
  storage: Storage = window.localStorage,
): boolean {
  try {
    storage.setItem(THEME_STORAGE_KEY, preference);
    return true;
  } catch {
    return false;
  }
}
