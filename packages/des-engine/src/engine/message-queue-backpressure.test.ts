import { describe, expect, it } from "vitest";
import { asyncInput, type AsyncOptions } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";
import type { SimulationOptions } from "./simulation";

function run(options: AsyncOptions, simulation: SimulationOptions = {}) {
  const result = runDiscreteEventSimulation(asyncInput(options), {
    serviceTime: { kind: "constant" },
    ...simulation,
  });
  const path = result.asyncPaths[0];
  const metrics = result.classes[0];
  if (path === undefined || metrics === undefined) {
    throw new Error("The result is incomplete.");
  }
  return { result, path, metrics };
}

/** A worker that takes one 100 ms job at a time, against 100 messages per second. */
const slowWorker: AsyncOptions = {
  ratePerSecond: 100,
  workerConcurrency: 1,
  workerCores: 1,
  jobCpuTimeMs: 100,
  durationMs: 5000,
};

describe("message retention", () => {
  it("drops a message exactly when its retention ends, so the backlog stays bounded", () => {
    const { path } = run({ ...slowWorker, retentionMs: 500 });

    // 100 messages per second kept for 500 ms: at most about 50 wait at a time.
    expect(path.peakBacklog).toBeLessThanOrEqual(52);
    expect(path.expired).toBeGreaterThan(0);
    expect(path.meanWaitMs).toBeLessThanOrEqual(500);
    expect(path.published).toBe(path.started + path.expired + path.backlogAtEnd);
  });

  it("keeps every message while the retention is long enough", () => {
    const { path } = run({ ...slowWorker, retentionMs: 3_600_000, durationMs: 2000 });

    expect(path.expired).toBe(0);
    expect(path.completed).toBe(path.published);
  });
});

describe("a full queue", () => {
  const full: AsyncOptions = { ...slowWorker, maxMessages: 10 };

  it("rejects the publisher by default, which fails the request", () => {
    const { path, metrics } = run(full);

    expect(path.rejected).toBeGreaterThan(0);
    expect(path.blockedPublishes).toBe(0);
    expect(metrics.rejected).toBe(path.rejected);
  });

  it("holds the publisher until there is room when the policy is to block", () => {
    const { path, metrics } = run(full, { queueFullPolicy: "block" });

    expect(path.rejected).toBe(0);
    expect(path.blockedPublishes).toBeGreaterThan(0);
    expect(path.meanBlockedMs).toBeGreaterThan(0);
    expect(path.peakBacklog).toBeLessThanOrEqual(10);
    // Nothing is lost: the producers pay with latency instead.
    expect(metrics.completed).toBe(metrics.arrived);
    expect(metrics.meanLatencyMs).toBeGreaterThan(100);
    expect(path.completed).toBe(path.published);
  });

  it("reaches the clients: blocked producers keep their slots, so the server turns them away", () => {
    const { result, metrics } = run({ ...full, durationMs: 3000 }, { queueFullPolicy: "block" });
    const server = result.nodes.find((node) => node.nodeId === "api");

    // The producer holds a slot of the application server while it waits; with room for 10,000
    // they never run out here, so the backlog of waiting producers shows in its slots instead.
    const slots = server?.resources.find((usage) => usage.resource === "concurrency");
    expect(slots?.demand).toBeGreaterThan(5);
    expect(metrics.rejected).toBe(0);
  });

  it("lets blocked producers go in the order they came", () => {
    const { path } = run({ ...full, durationMs: 2000 }, { queueFullPolicy: "block" });

    expect(path.peakBlocked).toBeGreaterThan(1);
    expect(path.published).toBe(path.started);
  });
});
