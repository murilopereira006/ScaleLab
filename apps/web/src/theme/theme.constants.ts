import type { ThemePreference } from "./theme.types";

export const THEME_STORAGE_KEY = "scalelab.theme";
export const DEFAULT_THEME_PREFERENCE: ThemePreference = "system";
export const DARK_COLOR_SCHEME_QUERY = "(prefers-color-scheme: dark)";

export const THEME_PREFERENCE_LABELS: Readonly<Record<ThemePreference, string>> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};
