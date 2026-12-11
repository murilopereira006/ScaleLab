import type { ResolvedTheme } from "./theme.types";

export function applyTheme(
  theme: ResolvedTheme,
  root: HTMLElement = document.documentElement,
): void {
  root.dataset["theme"] = theme;
}
