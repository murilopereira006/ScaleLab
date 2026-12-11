import type { SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { chainInput } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";

const closed = (
  users: number,
  thinkTimeMs: number,
  extra: Parameters<typeof chainInput>[0] = {},
): SimulationInput => ({
  ...chainInput({
    cpuTimeMs: 10,
    durationMs: 120_000,
    maxConcurrency: 100_000,
    maxQueue: 100_000,
    ...extra,
  }),
  population: { users, thinkTimeMs },
});

function run(input: SimulationInput) {
  const result = runDiscreteEventSimulation(input);
  const metrics = result.classes[0];
  if (metrics === undefined) {
    throw new Error("No classes.");
  }
  return { result, metrics, throughput: (metrics.completed * 1000) / result.simulatedDurationMs };
}

describe("closed workload", () => {
  it("follows the interactive response time law: users / (response time + think time)", () => {
    const input = closed(20, 800);
    const { metrics, throughput } = run(input);
    const expected = (20 * 1000) / (metrics.meanLatencyMs + 800);

    expect(Math.abs(throughput - expected) / expected).toBeLessThan(0.03);
  });

  it("does not send more requests than the system answers: the load limits itself", () => {
    // 10 ms of one core allows 100 requests per second at most, however many users there are.
    const { throughput, metrics } = run(closed(500, 50, { durationMs: 60_000 }));

    expect(throughput).toBeLessThan(101);
    expect(throughput).toBeGreaterThan(90);
    expect(metrics.rejected).toBe(0);
    // The users wait in the queue: a long response time, not a lost request.
    expect(metrics.meanLatencyMs).toBeGreaterThan(1000);
  });

  it("is bounded by the number of users in the system at any time", () => {
    const { result } = run(closed(7, 100));
    const slots = result.nodes
      .find((node) => node.nodeId === "api-0")
      ?.resources.find((usage) => usage.resource === "concurrency");

    expect(slots?.demand).toBeLessThanOrEqual(7);
  });

  it("is an open workload when there is no population, unchanged", () => {
    const open = chainInput({ ratePerSecond: 50, durationMs: 5000 });

    expect(runDiscreteEventSimulation(open)).toEqual(runDiscreteEventSimulation({ ...open }));
    expect(runDiscreteEventSimulation(open).classes[0]?.arrived).toBeGreaterThan(200);
  });

  it("gives the same result for the same seed, and a different one for another", () => {
    expect(run(closed(10, 300)).result).toEqual(run(closed(10, 300)).result);
    expect(run(closed(10, 300)).metrics.arrived).not.toBe(
      run({ ...closed(10, 300), seed: 99 }).metrics.arrived,
    );
  });

  it("stops sending requests when the workload ends, and lets the last ones finish", () => {
    const { result, metrics } = run(closed(5, 200, { durationMs: 10_000 }));

    expect(metrics.completed + metrics.rejected + metrics.timedOut + metrics.failed).toBe(
      metrics.arrived,
    );
    expect(result.simulatedDurationMs).toBeLessThan(11_000);
  });
});
