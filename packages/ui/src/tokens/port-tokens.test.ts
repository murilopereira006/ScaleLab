import { describe, expect, it } from "vitest";
import tokensCss from "../tokens.css?raw";
import { resolveThemeTokens } from "./resolve-theme-colors";

/** The kinds of port of the catalog (`PORT_KINDS` of the domain), each with a token of its own. */
const PORT_KINDS = ["request", "sql", "cache", "message"] as const;

describe.each(["light", "dark"] as const)("colors of the types of port, %s theme", (theme) => {
  const tokens = resolveThemeTokens(tokensCss, theme);
  const colors = PORT_KINDS.map((kind) => tokens.get(`--sl-color-port-${kind}`));

  it("has a color for every type of port, and no two are alike", () => {
    expect(colors.every((color) => color !== undefined)).toBe(true);
    expect(new Set(colors).size).toBe(PORT_KINDS.length);
  });
});

describe("the dark palette of the types of port", () => {
  it("is blue for a request, purple for a SQL query, green for a cache lookup and yellow for a message", () => {
    const tokens = resolveThemeTokens(tokensCss, "dark");
    expect(PORT_KINDS.map((kind) => tokens.get(`--sl-color-port-${kind}`))).toEqual([
      "#60a5fa",
      "#c084fc",
      "#34d399",
      "#fbbf24",
    ]);
  });
});
