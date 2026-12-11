import { describe, expect, it } from "vitest";
import { EdgeMetricsCollector, edgeIntervalToSamples, type EdgeCounters } from "./edge-metrics";

const edge = (overrides: Partial<EdgeCounters> = {}): EdgeCounters => ({
  from: "api",
  to: "db",
  calls: 0,
  errors: 0,
  latencySumMs: 0,
  ...overrides,
});

describe("EdgeMetricsCollector", () => {
  it("turns the counters of a connection into traffic, errors and latency", () => {
    const collector = new EdgeMetricsCollector();
    collector.record({ timeMs: 0, edges: [edge()] });

    const [interval] = collector.record({
      timeMs: 2000,
      edges: [edge({ calls: 500, errors: 50, latencySumMs: 10_000 })],
    });

    expect(interval).toMatchObject({
      from: "api",
      to: "db",
      callsPerSecond: 250,
      meanLatencyMs: 20,
    });
    expect(interval?.errorRatio).toBeCloseTo(0.1, 12);
  });

  it("follows each connection on its own, and starts a new one at zero", () => {
    const collector = new EdgeMetricsCollector();
    collector.record({ timeMs: 0, edges: [edge()] });

    collector.record({
      timeMs: 1000,
      edges: [edge({ calls: 10 }), edge({ from: "client", to: "api", calls: 40 })],
    });

    expect(collector.series("api", "db")[0]?.callsPerSecond).toBe(10);
    expect(collector.series("client", "api")[0]?.callsPerSecond).toBe(40);
    expect(collector.latest()).toHaveLength(2);
  });

  it("has no error ratio or latency for an interval without calls", () => {
    const collector = new EdgeMetricsCollector();
    collector.record({ timeMs: 0, edges: [edge({ calls: 5, errors: 1, latencySumMs: 50 })] });

    const [interval] = collector.record({
      timeMs: 1000,
      edges: [edge({ calls: 5, errors: 1, latencySumMs: 50 })],
    });

    expect(interval).toMatchObject({ callsPerSecond: 0, errorRatio: 0, meanLatencyMs: 0 });
  });

  it("keeps the last intervals and gives simulated samples with units", () => {
    const collector = new EdgeMetricsCollector(2);
    for (let time = 0; time <= 4000; time += 1000) {
      collector.record({ timeMs: time, edges: [edge({ calls: time / 10 })] });
    }
    const interval = collector.latest()[0];
    const samples = interval === undefined ? [] : edgeIntervalToSamples(interval);

    expect(collector.series("api", "db")).toHaveLength(2);
    expect(samples.map((sample) => [sample.name, sample.unit, sample.origin])).toEqual([
      ["edge.traffic", "requests/s", "simulated"],
      ["edge.latency", "ms", "simulated"],
      ["edge.error_ratio", "ratio", "simulated"],
    ]);
    expect(() => new EdgeMetricsCollector(0)).toThrow(RangeError);
  });
});
