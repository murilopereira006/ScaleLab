import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { ReferencePanel } from "./ReferencePanel";
import { FIGURE_KINDS, FIGURE_KIND_ENTRIES, REFERENCE_SECTIONS } from "./reference-content";

describe("reference content", () => {
  it("says what each of the four kinds of figure means, in both languages", () => {
    expect(FIGURE_KIND_ENTRIES.map((entry) => entry.kind)).toEqual([...FIGURE_KINDS]);
    for (const entry of FIGURE_KIND_ENTRIES) {
      for (const text of [entry.name, entry.meaning, entry.examples]) {
        expect(text.en.length).toBeGreaterThan(5);
        expect(text["pt-BR"].length).toBeGreaterThan(5);
        expect(text.en).not.toBe(text["pt-BR"]);
      }
    }
  });

  it("has formulas, assumptions and limits for every model, in both languages", () => {
    expect(REFERENCE_SECTIONS.map((section) => section.id)).toEqual([
      "analytical",
      "discrete-event",
      "hybrid",
      "cache",
      "cost",
      "objectives",
    ]);
    for (const section of REFERENCE_SECTIONS) {
      expect(section.formulas.length).toBeGreaterThan(0);
      expect(section.assumptions.length).toBeGreaterThan(0);
      expect(section.limits.length).toBeGreaterThan(0);
      for (const line of [
        section.title,
        section.summary,
        ...section.formulas,
        ...section.assumptions,
        ...section.limits,
      ]) {
        expect(line["pt-BR"].length).toBeGreaterThan(0);
        expect(line.en.length).toBeGreaterThan(0);
      }
    }
  });

  it("says plainly that the hybrid engine has no percentiles for what is fluid", () => {
    const hybrid = REFERENCE_SECTIONS.find((section) => section.id === "hybrid");
    expect(JSON.stringify(hybrid?.limits)).toContain("no percentiles");
  });
});

describe("reference panel", () => {
  it("lists the four kinds of figure and opens a model to show its formulas and limits", () => {
    renderWithLocale(<ReferencePanel />, "en");
    const kinds = screen.getByRole("region", { name: "How sure is a figure" });
    for (const name of ["Measured (simulated)", "Estimated", "Approximate", "Unavailable"]) {
      expect(within(kinds).getByText(name)).toBeTruthy();
    }
    fireEvent.click(screen.getByText(/^Hybrid engine \(fluid \+ events\)/));
    expect(screen.getAllByText(/no percentiles/).length).toBeGreaterThan(0);
    expect(screen.getAllByText("What it leaves out").length).toBeGreaterThan(0);
    expect(screen.getByText(/docs\/mathematical-models\/reference\.md/)).toBeTruthy();
  });

  it("is in Brazilian Portuguese", () => {
    renderWithLocale(<ReferencePanel />, "pt-BR");
    expect(screen.getByRole("region", { name: "Quão certo é um valor" })).toBeTruthy();
    expect(screen.getByText("Medido (simulado)")).toBeTruthy();
    expect(screen.getByText(/^Motor analítico/)).toBeTruthy();
  });
});
