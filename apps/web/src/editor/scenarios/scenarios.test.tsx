import { projectDraftSchema } from "@scalelab/application";
import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { peakRatePerSecond } from "./ScenarioManagerContainer";
import { ScenarioManager, type ScenarioComparison, type ScenarioRow } from "./ScenarioManager";
import { bestColumns } from "./scenario-metrics";
import { MAX_SCENARIOS, uniqueScenarioName, useScenarioStore } from "./scenario-store";

const draft = (name: string, rate = 100) =>
  projectDraftSchema.parse({
    name,
    architecture: { name, nodes: [], edges: [] },
    requestClasses: [],
    workload: {
      profile: { kind: "constant", requestsPerSecond: rate },
      durationMs: 1000,
      classMix: [],
      arrivalModel: "poisson",
    },
    seed: 3,
    interventions: [],
    layout: { nodePositions: {} },
  });

describe("best figure of a row", () => {
  it("marks the highest for what should be high and the lowest for what should be low", () => {
    expect(bestColumns("success-ratio", [0.9, 0.99, 0.95])).toEqual([1]);
    expect(bestColumns("latency-mean-ms", [50, 20, 90])).toEqual([1]);
  });

  it("marks every tie, none when all are equal, and none when fewer than two were measured", () => {
    expect(bestColumns("cost-period", [10, 10, 30])).toEqual([0, 1]);
    expect(bestColumns("cost-period", [10, 10])).toEqual([]);
    expect(bestColumns("cost-period", [10, null])).toEqual([]);
    expect(bestColumns("cost-period", [null, 5, null, 9])).toEqual([1]);
  });
});

describe("the highest rate of a workload", () => {
  it("reads it from each kind of profile", () => {
    expect(peakRatePerSecond(draft("a", 250))).toBe(250);
    const ramp = projectDraftSchema.parse({
      ...draft("r"),
      workload: {
        profile: { kind: "ramp", startRequestsPerSecond: 10, endRequestsPerSecond: 90 },
        durationMs: 1000,
        classMix: [],
        arrivalModel: "poisson",
      },
    });
    expect(peakRatePerSecond(ramp)).toBe(90);
    expect(peakRatePerSecond({ ...draft("none"), workload: null })).toBe(0);
  });
});

describe("saved scenarios", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useScenarioStore.setState({ scenarios: [] });
  });

  it("keeps a copy of a project, in memory and in the browser, and takes it away", () => {
    const saved = useScenarioStore.getState().add("Baseline", draft("Project"));
    expect(saved?.name).toBe("Baseline");
    expect(useScenarioStore.getState().scenarios).toHaveLength(1);
    expect(window.localStorage.getItem("scalelab.scenarios.v1")).toContain("Baseline");

    useScenarioStore.getState().remove(saved?.id ?? "");
    expect(useScenarioStore.getState().scenarios).toEqual([]);
    expect(window.localStorage.getItem("scalelab.scenarios.v1")).toBe("[]");
  });

  it("refuses a scenario past the limit", () => {
    for (let index = 0; index < MAX_SCENARIOS; index += 1) {
      useScenarioStore.getState().add(`S${String(index)}`, draft("P"));
    }
    expect(useScenarioStore.getState().add("one more", draft("P"))).toBeNull();
  });

  it("gives a copy a name nobody has", () => {
    const base = [
      { id: "1", name: "Plan", draft: draft("P") },
      { id: "2", name: "Plan (2)", draft: draft("P") },
    ];
    expect(uniqueScenarioName("New", base)).toBe("New");
    expect(uniqueScenarioName("Plan", base)).toBe("Plan (3)");
  });
});

const rows: readonly ScenarioRow[] = [
  { id: "a", name: "Baseline", nodeCount: 3, seed: 1, peakRatePerSecond: 100 },
  { id: "b", name: "With cache", nodeCount: 4, seed: 1, peakRatePerSecond: 100 },
];

function setup(
  overrides: Partial<Parameters<typeof ScenarioManager>[0]> = {},
  locale: "en" | "pt-BR" = "en",
) {
  const handlers = {
    onToggle: vi.fn(),
    onClone: vi.fn(),
    onOpen: vi.fn(),
    onDelete: vi.fn(),
    onCompare: vi.fn(),
  };
  renderWithLocale(
    <ScenarioManager
      scenarios={rows}
      maxScenarios={MAX_SCENARIOS}
      defaultName="Project (copy)"
      selected={new Set(["b"])}
      comparison={null}
      {...handlers}
      {...overrides}
    />,
    locale,
  );
  return handlers;
}

describe("scenario manager", () => {
  it("clones the project under the name typed, or the suggested one", () => {
    const { onClone } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Save the project as a scenario" }));
    expect(onClone).toHaveBeenLastCalledWith("Project (copy)");
    fireEvent.change(screen.getByRole("textbox", { name: "Name of the copy" }), {
      target: { value: " Plan B " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save the project as a scenario" }));
    expect(onClone).toHaveBeenLastCalledWith("Plan B");
  });

  it("lists the scenarios with what they are, and opens, selects and deletes them", () => {
    const { onOpen, onDelete, onToggle } = setup();
    const list = screen.getByRole("list", { name: "Saved scenarios" });
    expect(within(list).getByText("4 components, seed 1, load up to 100 requests/s")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open With cache" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete Baseline" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Compare Baseline" }));
    expect(onOpen).toHaveBeenCalledWith("b");
    expect(onDelete).toHaveBeenCalledWith("a");
    expect(onToggle).toHaveBeenCalledWith("a");
    expect(
      screen.getByRole<HTMLInputElement>("checkbox", { name: "Compare With cache" }).checked,
    ).toBe(true);
  });

  it("warns that opening replaces the project, and compares only with something selected", () => {
    setup();
    expect(screen.getByText(/Opening a scenario replaces the project on screen/)).toBeTruthy();
    setup({ selected: new Set() });
    const buttons = screen.getAllByRole<HTMLButtonElement>("button", {
      name: "Compare the project with the selected scenarios",
    });
    expect(buttons[0]?.disabled).toBe(false);
    expect(buttons[1]?.disabled).toBe(true);
  });

  it("refuses to save past the limit and says so", () => {
    setup({ maxScenarios: 2 });
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Save the project as a scenario" })
        .disabled,
    ).toBe(true);
    expect(
      screen.getByText("The list is full (2 scenarios). Delete one to save another."),
    ).toBeTruthy();
  });

  it("says there are none yet", () => {
    setup({ scenarios: [] });
    expect(screen.getByText("No scenarios yet.")).toBeTruthy();
  });

  const done = (seedB: number): ScenarioComparison => ({
    status: "done",
    currency: "USD",
    columns: [
      {
        id: "current",
        name: "Current project",
        seed: 1,
        peakRatePerSecond: 100,
        metrics: {
          "success-ratio": 0.9,
          "latency-mean-ms": 200,
          "latency-p95-ms": null,
          "max-utilization": 0.9,
          "cost-period": 100,
          "cost-per-million-requests": 3,
        },
      },
      {
        id: "b",
        name: "With cache",
        seed: seedB,
        peakRatePerSecond: 100,
        metrics: {
          "success-ratio": 0.99,
          "latency-mean-ms": 80,
          "latency-p95-ms": null,
          "max-utilization": 0.4,
          "cost-period": 130,
          "cost-per-million-requests": 2,
        },
      },
    ],
  });

  it("puts the scenarios side by side, marks the best of each row in words and says what is unknown", () => {
    setup({ comparison: done(1) });
    const table = screen.getByRole("table");
    const latency = within(table).getByText("Mean latency (ms)").closest("tr");
    expect(latency?.textContent).toContain("200");
    expect(latency?.textContent).toContain("80");
    expect(latency?.textContent).toMatch(/80.*best/);
    expect(
      within(table).getByText("95th percentile latency (ms)").closest("tr")?.textContent,
    ).toContain("unavailable");
    const cost = within(table).getByText("Cost of the period").closest("tr");
    expect(cost?.textContent).toContain("$100.00");
    expect(cost?.textContent).toMatch(/\$100\.00.*best/);
    expect(screen.queryByText(/do not share the same seed and load/)).toBeNull();
  });

  it("says when the scenarios were not run with the same seed and load", () => {
    setup({ comparison: done(9) });
    expect(screen.getByText("These scenarios do not share the same seed and load.")).toBeTruthy();
  });

  it("shows a comparison that is running or failed", () => {
    setup({ comparison: { status: "running" } });
    expect(screen.getByRole("status").textContent).toBe("Running the simulations…");
    setup({ comparison: { status: "failed", message: "boom" } });
    expect(screen.getByRole("alert").textContent).toContain("boom");
  });

  it("is translated to Brazilian Portuguese", () => {
    setup({}, "pt-BR");
    expect(screen.getByRole("button", { name: "Salvar o projeto como cenário" })).toBeTruthy();
    expect(
      screen.getByText("4 componentes, semente 1, carga de até 100 requisições/s"),
    ).toBeTruthy();
  });
});
