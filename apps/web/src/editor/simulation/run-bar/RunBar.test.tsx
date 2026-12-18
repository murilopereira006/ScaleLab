import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithLocale } from "../../../test-utils/render-with-locale";
import { RunBar } from "./RunBar";
import type { RunFigures } from "./run-figures";

const FIGURES: RunFigures = {
  served: 9990,
  lost: 10,
  servedRate: 0.999,
  meanLatencyMs: 42,
  throughputPerSecond: 200,
};

function renderBar(
  overrides: Partial<Parameters<typeof RunBar>[0]> = {},
  locale: "en" | "pt-BR" = "en",
) {
  return renderWithLocale(
    <RunBar
      status="running"
      canRun
      figures={FIGURES}
      timeMs={30_000}
      durationMs={60_000}
      step={{ index: 60, count: 120 }}
      controls={<button type="button">Run simulation</button>}
      {...overrides}
    />,
    locale,
  );
}

describe("run bar", () => {
  it("leads with the share of the traffic served, then what was lost", () => {
    renderBar();
    const bar = screen.getByRole("region", { name: "The run so far" });
    const text = bar.textContent;
    expect(text.indexOf("Served")).toBeLessThan(text.indexOf("Lost"));
    expect(text).toContain("99.90");
    expect(text).toContain("High target 99.9%");
    expect(text).toContain("30/60");
  });

  it("shows dashes, not zeros, before the run has a step", () => {
    renderBar({
      status: "idle",
      step: null,
      figures: {
        served: 0,
        lost: 0,
        servedRate: null,
        meanLatencyMs: null,
        throughputPerSecond: null,
      },
    });
    expect(screen.getAllByText("—").length).toBe(5);
  });

  it("says why a run cannot start while the project is incomplete", () => {
    renderBar({ status: "idle", canRun: false });
    expect(screen.getByRole("status").textContent).toMatch(/Complete the project/);
  });

  it("is translated to Brazilian Portuguese", () => {
    renderBar({}, "pt-BR");
    expect(screen.getByRole("region", { name: "A execução até agora" })).toBeTruthy();
    expect(screen.getByText("Atendidas")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe(
      "Em execução · passo 60 de 120, 30 s de tempo virtual",
    );
  });
});
