import type { HybridFrame } from "@scalelab/hybrid-engine";
import { describe, expect, it } from "vitest";
import { computeRunFigures } from "./run-figures";

function frame(
  index: number,
  classes: readonly { completed: number; rejected: number; meanLatencyMs: number }[],
): HybridFrame {
  return {
    index,
    startMs: index * 500,
    endMs: (index + 1) * 500,
    ratePerSecond: 0,
    nodes: [],
    classes: classes.map((entry, classIndex) => ({
      requestClassId: `class-${String(classIndex)}`,
      requests: entry.completed + entry.rejected,
      ...entry,
    })),
  };
}

describe("run figures", () => {
  it("are empty before the run has a step", () => {
    expect(computeRunFigures([])).toEqual({
      served: 0,
      lost: 0,
      servedRate: null,
      meanLatencyMs: null,
      throughputPerSecond: null,
    });
  });

  it("sum what was served and lost over the steps, across classes", () => {
    const figures = computeRunFigures([
      frame(0, [{ completed: 90, rejected: 0, meanLatencyMs: 10 }]),
      frame(1, [
        { completed: 100, rejected: 5, meanLatencyMs: 40 },
        { completed: 10, rejected: 5, meanLatencyMs: 10 },
      ]),
    ]);

    expect(figures.served).toBe(200);
    expect(figures.lost).toBe(10);
    expect(figures.servedRate).toBeCloseTo(200 / 210, 10);
  });

  it("weight the latency by how many requests each step answered", () => {
    const figures = computeRunFigures([
      frame(0, [{ completed: 100, rejected: 0, meanLatencyMs: 10 }]),
      frame(1, [{ completed: 300, rejected: 0, meanLatencyMs: 50 }]),
    ]);

    expect(figures.meanLatencyMs).toBeCloseTo(40, 10);
  });

  it("give the throughput of the latest step, per second", () => {
    const figures = computeRunFigures([
      frame(0, [{ completed: 60, rejected: 0, meanLatencyMs: 1 }]),
    ]);

    expect(figures.throughputPerSecond).toBe(120);
  });
});
