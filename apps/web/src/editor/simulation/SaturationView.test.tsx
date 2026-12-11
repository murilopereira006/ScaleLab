import type { HybridFrame } from "@scalelab/hybrid-engine";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithLocale } from "../../test-utils/render-with-locale";
import { SaturationView } from "./SaturationView";
import { buildSaturationCells, queueBar } from "./saturation";

const frame: HybridFrame = {
  index: 3,
  startMs: 1000,
  endMs: 1500,
  ratePerSecond: 500,
  nodes: [
    { nodeId: "idle", mode: "fluid", arrivals: 0, utilization: 0, rejections: 0, queued: 0 },
    { nodeId: "ok", mode: "fluid", arrivals: 10, utilization: 0.4, rejections: 0, queued: 0.3 },
    { nodeId: "high", mode: "discrete", arrivals: 10, utilization: 0.8, rejections: 0, queued: 4 },
    { nodeId: "full", mode: "discrete", arrivals: 10, utilization: 1.2, rejections: 5, queued: 25 },
  ],
  classes: [],
};

describe("saturation cells", () => {
  it("classify utilization with the thresholds of the analysis and turn counts into rates", () => {
    const cells = buildSaturationCells(frame);
    expect(cells.map((cell) => cell.status)).toEqual(["idle", "ok", "high", "saturated"]);
    expect(cells[3]?.rejectionsPerSecond).toBe(10);
  });

  it("draws the queue as marks, capped, with a plus past the limit", () => {
    expect(queueBar(0)).toBe("");
    expect(queueBar(3)).toBe("▮▮▮");
    expect(queueBar(25)).toBe("▮▮▮▮▮▮▮▮▮▮+");
  });
});

describe("saturation view", () => {
  function tile(name: string) {
    return screen.getByText(name).closest("li") as HTMLElement;
  }

  it("says the status in words and symbols, not only in color, and shows the queue", () => {
    renderWithLocale(<SaturationView frame={frame} nameOfNode={(id) => id.toUpperCase()} />, "en");
    const full = within(tile("FULL"));
    expect(full.getByText(/Saturated/)).toBeTruthy();
    expect(full.getByText(/120%/)).toBeTruthy();
    expect(full.getByText("Queue: 25 calls")).toBeTruthy();
    expect(full.getByText(/Turning away 10 requests\/s/)).toBeTruthy();
    expect(tile("HIGH").textContent).toContain("▲");
    expect(tile("OK").textContent).toContain("✓");
    expect(tile("HIGH").getAttribute("data-status")).toBe("high");
  });

  it("separates estimated from simulated figures", () => {
    renderWithLocale(<SaturationView frame={frame} nameOfNode={(id) => id.toUpperCase()} />, "en");
    expect(within(tile("OK")).getByText("estimated")).toBeTruthy();
    expect(within(tile("HIGH")).getByText("simulated")).toBeTruthy();
  });

  it("shows a component that is down as down, with a symbol and a dashed border", () => {
    renderWithLocale(
      <SaturationView frame={frame} nameOfNode={(id) => id.toUpperCase()} downNodeIds={["high"]} />,
      "en",
    );
    const down = tile("HIGH");
    expect(down.getAttribute("data-status")).toBe("down");
    expect(down.textContent).toContain("⛔");
    expect(within(down).getByText(/Down/)).toBeTruthy();
    expect(down.className).toContain("border-dashed");
  });

  it("is translated to Brazilian Portuguese", () => {
    renderWithLocale(
      <SaturationView frame={frame} nameOfNode={(id) => id.toUpperCase()} />,
      "pt-BR",
    );
    expect(screen.getByRole("heading", { name: "Saturação e filas" })).toBeTruthy();
    expect(within(tile("FULL")).getByText("Fila: 25 chamadas")).toBeTruthy();
    expect(within(tile("FULL")).getByText(/Saturado/i)).toBeTruthy();
  });
});
