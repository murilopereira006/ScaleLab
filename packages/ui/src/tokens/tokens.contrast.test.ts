import { describe, expect, it } from "vitest";
import { calculateContrastRatio } from "../contrast/wcag-contrast";
import tokensCss from "../tokens.css?raw";
import { resolveThemeTokens } from "./resolve-theme-colors";

const MINIMUM_TEXT_CONTRAST = 4.5;
const MINIMUM_NON_TEXT_CONTRAST = 3;

const TEXT_PAIRS = [
  ["--sl-color-text", "--sl-color-surface"],
  ["--sl-color-text", "--sl-color-surface-sunken"],
  ["--sl-color-text", "--sl-color-surface-raised"],
  ["--sl-color-text-muted", "--sl-color-surface"],
  ["--sl-color-text-muted", "--sl-color-surface-sunken"],
  ["--sl-color-text-muted", "--sl-color-surface-raised"],
  ["--sl-color-on-accent", "--sl-color-accent"],
  ["--sl-color-on-accent", "--sl-color-accent-strong"],
  ["--sl-color-accent", "--sl-color-surface"],
  ["--sl-color-success", "--sl-color-surface"],
  ["--sl-color-warning", "--sl-color-surface"],
  ["--sl-color-danger", "--sl-color-surface"],
  ["--sl-color-success", "--sl-color-surface-sunken"],
  ["--sl-color-warning", "--sl-color-surface-sunken"],
  ["--sl-color-danger", "--sl-color-surface-sunken"],
  ["--sl-color-on-shell", "--sl-color-shell"],
  ["--sl-color-on-shell-muted", "--sl-color-shell"],
  ["--sl-color-shell-accent", "--sl-color-shell"],
  ...[
    "--sl-color-port-request",
    "--sl-color-port-sql",
    "--sl-color-port-cache",
    "--sl-color-port-message",
  ].flatMap((token) =>
    ["--sl-color-surface", "--sl-color-surface-sunken", "--sl-color-surface-raised"].map(
      (background) => [token, background] as const,
    ),
  ),
] as const;

const NON_TEXT_PAIRS = [
  ["--sl-color-focus-ring", "--sl-color-surface"],
  ["--sl-color-focus-ring", "--sl-color-surface-sunken"],
  // The fill of a load meter is read against the component it sits on.
  ...[
    "--sl-color-load-ok",
    "--sl-color-load-busy",
    "--sl-color-load-hot",
    "--sl-color-load-down",
  ].map((token) => [token, "--sl-color-surface-raised"] as const),
] as const;

function getColor(tokens: ReadonlyMap<string, string>, name: string): string {
  const value = tokens.get(name);
  if (value === undefined) {
    throw new Error(`Token "${name}" is not declared`);
  }
  return value;
}

describe.each(["light", "dark"] as const)("%s theme contrast (WCAG 2.2 AA)", (theme) => {
  const tokens = resolveThemeTokens(tokensCss, theme);

  it.each(TEXT_PAIRS)("%s on %s meets the text minimum", (foreground, background) => {
    const ratio = calculateContrastRatio(
      getColor(tokens, foreground),
      getColor(tokens, background),
    );

    expect(ratio).toBeGreaterThanOrEqual(MINIMUM_TEXT_CONTRAST);
  });

  it.each(NON_TEXT_PAIRS)("%s against %s meets the non-text minimum", (foreground, background) => {
    const ratio = calculateContrastRatio(
      getColor(tokens, foreground),
      getColor(tokens, background),
    );

    expect(ratio).toBeGreaterThanOrEqual(MINIMUM_NON_TEXT_CONTRAST);
  });
});
