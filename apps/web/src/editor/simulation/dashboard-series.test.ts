import type { HybridFrame } from "@scalelab/hybrid-engine";
import { describe, expect, it } from "vitest";
import { buildLineOption } from "./chart-option";
import { buildDashboardSeries } from "./dashboard-series";

function frame(index: number, overrides: Partial<HybridFrame> = {}): HybridFrame {
  return {
    index,
    startMs: index * 500,
    endMs: (index + 1) * 500,
    ratePerSecond: 100,
    nodes: [
      { nodeId: "api", mode: "discrete", arrivals: 50, utilization: 0.5, rejections: 0, queued: 0 },
      { nodeId: "db", mode: "fluid", arrivals: 50, utilization: 0.25, rejections: 0, queued: 0 },
    ],
    classes: [
      { requestClassId: "a", requests: 30, completed: 20, rejected: 5, meanLatencyMs: 10 },
      { requestClassId: "b", requests: 20, completed: 30, rejected: 0, meanLatencyMs: 20 },
    ],
    ...overrides,
  };
}

describe("dashboard series", () => {
  it("turn the counts of each step into rates per second of virtual time", () => {
    const series = buildDashboardSeries([frame(0), frame(1)]);
    expect(series.timesSec).toEqual([0.5, 1]);
    expect(series.offeredPerSecond).toEqual([100, 100]);
    // 50 completed in half a second.
    expect(series.completedPerSecond).toEqual([100, 100]);
    expect(series.rejectedPerSecond).toEqual([10, 10]);
  });

  it("weigh the latency by the requests answered and leave a gap when none was", () => {
    const series = buildDashboardSeries([
      frame(0),
      frame(1, {
        classes: [
          { requestClassId: "a", requests: 1, completed: 0, rejected: 1, meanLatencyMs: 0 },
        ],
      }),
    ]);
    expect(series.latencyMs[0]).toBeCloseTo((20 * 10 + 30 * 20) / 50, 9);
    expect(series.latencyMs[1]).toBeNull();
  });

  it("follow each node as a percentage and remember whether it is simulated or estimated", () => {
    const series = buildDashboardSeries([frame(0)]);
    expect(series.nodes).toEqual([
      { nodeId: "api", mode: "discrete", percent: [50] },
      { nodeId: "db", mode: "fluid", percent: [25] },
    ]);
  });

  it("are empty without steps", () => {
    const series = buildDashboardSeries([]);
    expect(series.timesSec).toEqual([]);
    expect(series.nodes).toEqual([]);
  });
});

describe("line chart option", () => {
  const spec = {
    timesSec: [1, 2],
    lines: [
      { name: "A", values: [1, 2] },
      { name: "B", values: [3, null] },
    ],
    valueAxisName: "ms",
    timeAxisName: "s",
    percent: false,
    textColor: "#000",
    gridColor: "#ccc",
  };

  it("draws every line with a style of its own, not only a color", () => {
    const option = buildLineOption(spec) as { series: { lineStyle: { type: unknown } }[] };
    const types = option.series.map((entry) => JSON.stringify(entry.lineStyle.type));
    expect(new Set(types).size).toBe(2);
  });

  it("names the unit of the axis, turns animation off and fixes a percentage at 100", () => {
    const option = buildLineOption({ ...spec, percent: true }) as {
      animation: boolean;
      yAxis: { name: string; max: number };
    };
    expect(option.animation).toBe(false);
    expect(option.yAxis.name).toBe("ms");
    expect(option.yAxis.max).toBe(100);
  });
});
