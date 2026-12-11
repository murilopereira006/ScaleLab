import { describe, expect, it } from "vitest";
import { calculateContrastRatio } from "./wcag-contrast";

describe("calculateContrastRatio", () => {
  it("returns 21 for black on white", () => {
    expect(calculateContrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
  });

  it("returns 1 for identical colors", () => {
    expect(calculateContrastRatio("#1f5fd1", "#1f5fd1")).toBeCloseTo(1, 5);
  });

  it("is symmetric", () => {
    expect(calculateContrastRatio("#1f5fd1", "#ffffff")).toBeCloseTo(
      calculateContrastRatio("#ffffff", "#1f5fd1"),
      10,
    );
  });

  it("rejects colors that are not in #rrggbb form", () => {
    expect(() => calculateContrastRatio("red", "#ffffff")).toThrow(TypeError);
  });
});
