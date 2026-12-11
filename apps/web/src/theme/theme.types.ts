export type ResolvedTheme = "light" | "dark";

/** What the user chose. `system` defers to the operating system preference. */
export type ThemePreference = ResolvedTheme | "system";
