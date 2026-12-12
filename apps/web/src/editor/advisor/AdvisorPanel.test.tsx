import type { Recommendation } from "@scalelab/advisor";
import type { BeforeAfterResult } from "@scalelab/application";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { AdvisorPanel, type ExperimentState } from "./AdvisorPanel";

const recommendation: Recommendation = {
  id: "high-cpu:api",
  rule: "high-cpu",
  cause: "cpu-near-limit",
  severity: "warning",
  nodeId: "api",
  action: "add-replicas",
  parameters: { from: 2, to: 3 },
  risk: "low",
  riskReason: "adds-cost",
  evidence: [
    { metric: "cpu-utilization", value: 0.9, unit: "ratio", nodeId: "api" },
    { metric: "arrival-rate", value: 120, unit: "per-second", nodeId: "api" },
  ],
  addedCores: 4,
  patch: { id: "p", label: "Add replicas", operations: [] },
};

const result = {
  seed: 42,
  patch: recommendation.patch,
  before: { objectives: { id: "s", name: "s", status: "violated" } },
  after: { objectives: { id: "s", name: "s", status: "met" } },
  comparisons: [
    { metric: "latency-mean-ms", before: 200, after: 50, relativeChange: -0.75, verdict: "better" },
    { metric: "cost-period", before: 100, after: 150, relativeChange: 0.5, verdict: "worse" },
    {
      metric: "latency-p99-ms",
      before: null,
      after: null,
      relativeChange: null,
      verdict: "unknown",
    },
  ],
} as unknown as BeforeAfterResult;

function setup(
  overrides: Partial<Parameters<typeof AdvisorPanel>[0]> = {},
  locale: "en" | "pt-BR" = "en",
) {
  const handlers = { onCompare: vi.fn(), onApply: vi.fn(), onObjectives: vi.fn() };
  renderWithLocale(
    <AdvisorPanel
      recommendations={[recommendation]}
      nameOfNode={(id) => id.toUpperCase()}
      experiments={{}}
      applied={null}
      objectives={{ p95Ms: 500, availabilityPercent: 99 }}
      {...handlers}
      {...overrides}
    />,
    locale,
  );
  return handlers;
}

describe("advisor panel", () => {
  it("explains each recommendation: what, why, the evidence with units, the risk and the cost", () => {
    setup();
    const card = screen.getByRole("article");
    expect(
      within(card).getByRole("heading", { name: /Add replicas to API: from 2 to 3/ }),
    ).toBeTruthy();
    expect(within(card).getByText(/nearly all in use/)).toBeTruthy();
    // Each figure says which component it is about, and where it comes from.
    expect(within(card).getByText(/Use of the cores \(.*\): 90%/)).toBeTruthy();
    expect(within(card).getByText(/Requests arriving \(.*\): 120\/s/)).toBeTruthy();
    expect(within(card).getByText(/estimates of the analytical model at the peak/)).toBeTruthy();
    expect(within(card).getByText(/Risk: low\. It costs more\. Adds 4 cores\./)).toBeTruthy();
    expect(within(card).getByText("Warning")).toBeTruthy();
  });

  it("asks for the comparison and for the change, one recommendation at a time", () => {
    const { onCompare, onApply } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Compare before and after" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onCompare).toHaveBeenCalledWith(recommendation);
    expect(onApply).toHaveBeenCalledWith(recommendation);
  });

  it("shows the two runs side by side, with units, the change and the verdict in words", () => {
    const done: ExperimentState = { status: "done", result, currency: "USD" };
    setup({ experiments: { [recommendation.id]: done } });
    const table = screen.getByRole("table");
    const rows = within(table).getAllByRole("row");

    expect(
      screen.getByRole("heading", { name: "Before and after, with seed 42 and the same workload" }),
    ).toBeTruthy();
    expect(rows[1]?.textContent).toContain("Mean latency (ms)");
    expect(rows[1]?.textContent).toContain("200");
    expect(rows[1]?.textContent).toContain("-75%");
    expect(rows[1]?.textContent).toContain("Better");
    expect(rows[2]?.textContent).toContain("$100.00");
    expect(rows[2]?.textContent).toContain("Worse");
    expect(rows[3]?.textContent).toContain("unavailable");
    expect(screen.getByText("Before: not met. After: met.")).toBeTruthy();
  });

  it("says when the comparison is running and when it failed", () => {
    setup({ experiments: { [recommendation.id]: { status: "running" } } });
    expect(screen.getByRole("status").textContent).toBe("Running both simulations…");
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Compare before and after" }).disabled,
    ).toBe(true);
  });

  it("shows the reason a comparison could not be made", () => {
    setup({ experiments: { [recommendation.id]: { status: "failed", message: "Bad input" } } });
    expect(screen.getByRole("alert").textContent).toContain("Bad input");
  });

  it("changes the objectives of the comparison, and refuses values that are not valid", () => {
    const { onObjectives } = setup();
    fireEvent.change(
      screen.getByRole("spinbutton", { name: "95th percentile latency up to (ms)" }),
      {
        target: { value: "250" },
      },
    );
    expect(onObjectives).toHaveBeenCalledWith({ p95Ms: 250, availabilityPercent: 99 });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Answered requests at least (%)" }), {
      target: { value: "150" },
    });
    expect(onObjectives).toHaveBeenCalledTimes(1);
  });

  it("says when there is nothing to advise, when the project is incomplete and what was applied", () => {
    const { unmount } = renderWithLocale(
      <AdvisorPanel
        recommendations={[]}
        nameOfNode={String}
        experiments={{}}
        applied="Add replicas"
        onCompare={vi.fn()}
        onApply={vi.fn()}
        objectives={{ p95Ms: 500, availabilityPercent: 99 }}
        onObjectives={vi.fn()}
      />,
      "en",
    );
    expect(screen.getByText("No rule found a problem in this project.")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Applied: Add replicas.");
    unmount();
    setup({ recommendations: null });
    expect(screen.getByText(/Complete the project/)).toBeTruthy();
  });

  it("is translated to Brazilian Portuguese", () => {
    setup({}, "pt-BR");
    expect(
      screen.getByRole("heading", { name: /Adicionar réplicas a API: de 2 para 3/ }),
    ).toBeTruthy();
    expect(screen.getByText(/Risco: baixo\. Custa mais\. Acrescenta 4 núcleos\./)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Comparar antes e depois" })).toBeTruthy();
  });
});
