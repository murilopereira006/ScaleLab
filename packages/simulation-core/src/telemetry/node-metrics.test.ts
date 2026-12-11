import { describe, expect, it } from "vitest";
import { NodeMetricsCollector, nodeIntervalToSamples, type NodeCounters } from "./node-metrics";

const counters = (overrides: Partial<NodeCounters> = {}): NodeCounters => ({
  nodeId: "api",
  arrivals: 0,
  rejections: 0,
  completedCalls: 0,
  sojournTotalMs: 0,
  queued: 0,
  slotsInUse: 0,
  cpuBusyMs: 0,
  cpuCores: 4,
  slotBusyMs: 0,
  slots: 100,
  ...overrides,
});

describe("NodeMetricsCollector", () => {
  it("only sets the starting point with the first snapshot", () => {
    const collector = new NodeMetricsCollector();

    expect(collector.record({ timeMs: 0, nodes: [counters()] })).toEqual([]);
    expect(collector.latest()).toEqual([]);
  });

  it("turns the growth of the counters into rates, shares and a queue", () => {
    const collector = new NodeMetricsCollector();
    collector.record({ timeMs: 0, nodes: [counters()] });

    const [interval] = collector.record({
      timeMs: 2000,
      nodes: [
        counters({
          arrivals: 400,
          rejections: 40,
          completedCalls: 300,
          sojournTotalMs: 6000,
          queued: 7,
          cpuBusyMs: 4000,
          slotBusyMs: 40_000,
        }),
      ],
    });

    expect(interval?.arrivalsPerSecond).toBe(200);
    expect(interval?.throughputPerSecond).toBe(150);
    expect(interval?.rejectionRatio).toBeCloseTo(0.1, 12);
    // 4,000 core-ms over 2,000 ms of 4 cores: half the CPU. 40,000 slot-ms over 2,000 ms of 100: 20%.
    expect(interval?.cpuUtilization).toBeCloseTo(0.5, 12);
    expect(interval?.slotUtilization).toBeCloseTo(0.2, 12);
    expect(interval?.queueLength).toBe(7);
    expect(interval?.meanSojournMs).toBe(20);
  });

  it("measures each interval on its own, not since the start", () => {
    const collector = new NodeMetricsCollector();
    collector.record({ timeMs: 0, nodes: [counters()] });
    collector.record({ timeMs: 1000, nodes: [counters({ arrivals: 100 })] });

    const [second] = collector.record({ timeMs: 2000, nodes: [counters({ arrivals: 100 })] });

    expect(second?.arrivalsPerSecond).toBe(0);
  });

  it("has no utilization for a node without that resource", () => {
    const collector = new NodeMetricsCollector();
    collector.record({ timeMs: 0, nodes: [counters({ cpuCores: 0, slots: 0 })] });

    const [interval] = collector.record({
      timeMs: 1000,
      nodes: [counters({ cpuCores: 0, slots: 0 })],
    });

    expect(interval?.cpuUtilization).toBeNull();
    expect(interval?.slotUtilization).toBeNull();
  });

  it("keeps only the last intervals of a node", () => {
    const collector = new NodeMetricsCollector(3);
    for (let time = 0; time <= 6000; time += 1000) {
      collector.record({ timeMs: time, nodes: [counters({ arrivals: time / 10 })] });
    }

    expect(collector.series("api")).toHaveLength(3);
    expect(collector.series("api")[0]?.startMs).toBe(3000);
    expect(collector.series("ghost")).toEqual([]);
    expect(() => new NodeMetricsCollector(0)).toThrow(RangeError);
  });

  it("gives samples that are simulated and have a unit each", () => {
    const collector = new NodeMetricsCollector();
    collector.record({ timeMs: 0, nodes: [counters()] });
    const [interval] = collector.record({
      timeMs: 1000,
      nodes: [counters({ arrivals: 10, cpuBusyMs: 100 })],
    });

    const samples = interval === undefined ? [] : nodeIntervalToSamples(interval);

    expect(samples.every((sample) => sample.origin === "simulated")).toBe(true);
    expect(samples.map((sample) => [sample.name, sample.unit])).toContainEqual([
      "node.arrivals",
      "requests/s",
    ]);
    expect(samples.map((sample) => sample.name)).toContain("node.cpu_utilization");
    expect(samples.find((sample) => sample.name === "node.cpu_utilization")?.value).toBeCloseTo(
      0.025,
      12,
    );
  });
});
