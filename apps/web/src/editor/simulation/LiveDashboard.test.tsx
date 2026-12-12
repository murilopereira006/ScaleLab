import type { HybridFrame } from "@scalelab/hybrid-engine";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { SimulationPanel } from "./SimulationPanel";

vi.mock("./flow/PixiFlowCanvas", () => ({
  default: () => <div role="img" aria-label="flow" />,
}));

vi.mock("./EChartsLine", () => ({
  default: ({ ariaLabel }: { ariaLabel: string }) => <div role="img" aria-label={ariaLabel} />,
}));

const frames: readonly HybridFrame[] = [
  {
    index: 0,
    startMs: 0,
    endMs: 1000,
    ratePerSecond: 80,
    nodes: [
      { nodeId: "api", mode: "discrete", arrivals: 80, utilization: 0.6, rejections: 0, queued: 0 },
      { nodeId: "db", mode: "fluid", arrivals: 80, utilization: 0.3, rejections: 0, queued: 0 },
    ],
    classes: [
      { requestClassId: "a", requests: 80, completed: 70, rejected: 10, meanLatencyMs: 12 },
    ],
  },
];

function renderPanel(
  locale: "en" | "pt-BR",
  overrides: { canRun?: boolean; frames?: typeof frames } = {},
) {
  return renderWithLocale(
    <SimulationPanel
      status="running"
      progress={{ timeMs: 1000, stepIndex: 1, stepCount: 10 }}
      frames={overrides.frames ?? frames}
      canRun={overrides.canRun ?? true}
      onRun={() => undefined}
      onPause={() => undefined}
      onResume={() => undefined}
      onStop={() => undefined}
      onSpeed={() => undefined}
      durationMs={10_000}
      interventions={[]}
      rejectedInterventions={[]}
      controlNodes={[]}
      onIntervene={() => undefined}
      cachePoints={[]}
      cacheDefaults={{ memoryMegabytes: 64, keyspaceSize: 1000, ttlSeconds: null }}
      onAddCache={() => undefined}
      nameOfNode={(id) => id.toUpperCase()}
      nameOfClass={(id) => id}
      traces={[]}
      logs={[]}
      diagnostics={null}
      speed={1}
      graph={{ nodes: [{ id: "api", name: "API" }], edges: [], positions: {} }}
    />,
    locale,
  );
}

describe("simulation panel", () => {
  it("says the metrics are simulated and not a measurement of a real system", () => {
    renderPanel("en");
    expect(screen.getByText(/Simulated metrics in virtual time/)).toBeTruthy();
    expect(screen.getByText(/not measurements of a real system/)).toBeTruthy();
  });

  it("shows one chart per measure, with the unit in the heading and a text alternative", async () => {
    renderPanel("en");
    expect(screen.getByRole("heading", { name: "Throughput (requests/s)" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Mean latency (ms)" })).toBeTruthy();
    expect(await screen.findAllByRole("img")).toHaveLength(5);
    expect(
      await screen.findByRole("img", {
        name: /Throughput in requests\/s.*offered 80, completed 70/,
      }),
    ).toBeTruthy();
  });

  it("labels estimated figures apart from simulated ones for each node", async () => {
    renderPanel("en");
    expect(await screen.findByRole("img", { name: /API 60; DB 30/ })).toBeTruthy();
    expect(screen.getByText(/Latest \(%\): API 60; DB 30/)).toBeTruthy();
  });

  it("asks to run the simulation before there is anything to draw", () => {
    renderPanel("en", { frames: [] });
    expect(screen.getAllByText("Run the simulation to see its charts.").length).toBeGreaterThan(0);
  });

  it("disables the run button and says why while the project is incomplete", () => {
    renderPanel("en", { canRun: false });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Run simulation" }).disabled).toBe(
      true,
    );
    expect(screen.getByText(/Complete the project/)).toBeTruthy();
  });

  it("is translated to Brazilian Portuguese, with units", () => {
    renderPanel("pt-BR");
    expect(screen.getByRole("heading", { name: "Vazão (requisições/s)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Executar simulação" })).toBeTruthy();
    expect(screen.getByText(/não são medições de um sistema real/i)).toBeTruthy();
  });
});
