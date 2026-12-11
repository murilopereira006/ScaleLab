import { describe, expect, it } from "vitest";
import {
  AsyncMetricsCollector,
  asyncIntervalToSamples,
  type AsyncPathCounters,
} from "./async-metrics";

const path = (overrides: Partial<AsyncPathCounters> = {}): AsyncPathCounters => ({
  queueNodeId: "queue",
  workerNodeId: "worker",
  published: 0,
  started: 0,
  completed: 0,
  failed: 0,
  expired: 0,
  rejected: 0,
  backlog: 0,
  oldestMessageAgeMs: 0,
  sojournTotalMs: 0,
  ...overrides,
});

describe("AsyncMetricsCollector", () => {
  it("turns the counters into rates, backlog, age and end-to-end latency", () => {
    const collector = new AsyncMetricsCollector();
    collector.record({ timeMs: 0, paths: [path()] });

    const [interval] = collector.record({
      timeMs: 2000,
      paths: [
        path({
          published: 200,
          completed: 100,
          backlog: 80,
          oldestMessageAgeMs: 900,
          sojournTotalMs: 20_000,
          expired: 5,
          rejected: 3,
          failed: 2,
        }),
      ],
    });

    expect(interval).toMatchObject({
      publishedPerSecond: 100,
      completedPerSecond: 50,
      backlog: 80,
      oldestMessageAgeMs: 900,
      meanEndToEndMs: 200,
      lost: 10,
    });
  });

  it("measures each interval on its own", () => {
    const collector = new AsyncMetricsCollector();
    collector.record({ timeMs: 0, paths: [path()] });
    collector.record({
      timeMs: 1000,
      paths: [path({ published: 10, completed: 10, sojournTotalMs: 1000 })],
    });

    const [second] = collector.record({
      timeMs: 2000,
      paths: [path({ published: 10, completed: 10, sojournTotalMs: 1000 })],
    });

    expect(second).toMatchObject({ publishedPerSecond: 0, meanEndToEndMs: 0, lost: 0 });
  });

  it("keeps a series per path and the last intervals only", () => {
    const collector = new AsyncMetricsCollector(2);
    for (let time = 0; time <= 3000; time += 1000) {
      collector.record({ timeMs: time, paths: [path({ published: time })] });
    }

    expect(collector.series("queue", "worker")).toHaveLength(2);
    expect(collector.latest()).toHaveLength(1);
    expect(collector.series("queue", "other")).toEqual([]);
    expect(() => new AsyncMetricsCollector(0)).toThrow(RangeError);
  });

  it("gives simulated samples with units", () => {
    const collector = new AsyncMetricsCollector();
    collector.record({ timeMs: 0, paths: [path()] });
    const [interval] = collector.record({ timeMs: 1000, paths: [path({ backlog: 4 })] });
    const samples = interval === undefined ? [] : asyncIntervalToSamples(interval);

    expect(samples.every((sample) => sample.origin === "simulated")).toBe(true);
    expect(samples.find((sample) => sample.name === "async.backlog")).toMatchObject({
      unit: "messages",
      value: 4,
    });
    expect(samples.find((sample) => sample.name === "async.oldest_message_age")?.unit).toBe("ms");
  });
});
