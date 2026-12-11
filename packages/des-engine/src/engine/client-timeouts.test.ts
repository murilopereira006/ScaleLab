import { describe, expect, it } from "vitest";
import { chainInput, type ChainOptions } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";

const constant = { serviceTime: { kind: "constant" } } as const;

function run(options: ChainOptions) {
  const result = runDiscreteEventSimulation(
    chainInput({ arrivalModel: "deterministic", ...options }),
    constant,
  );
  const metrics = result.classes[0];
  const node = (id: string) => result.nodes.find((entry) => entry.nodeId === id);
  if (metrics === undefined) {
    throw new Error("The result has no classes.");
  }
  return { result, metrics, node };
}

describe("client timeouts", () => {
  it("does not touch a request that is answered in time", () => {
    const { metrics } = run({ cpuTimeMs: 10, clientTimeoutMs: 500, ratePerSecond: 10 });

    expect(metrics.timedOut).toBe(0);
    expect(metrics.completed).toBe(metrics.arrived);
  });

  it("counts a request once when the client gives up, and the answer never counts", () => {
    const { metrics } = run({ cpuTimeMs: 100, clientTimeoutMs: 50, ratePerSecond: 2 });

    expect(metrics.timedOut).toBe(metrics.arrived);
    expect(metrics.completed).toBe(0);
    expect(metrics.rejected).toBe(0);
  });

  it("lets the work go on after the client gave up, and measures it as wasted", () => {
    const { metrics, node } = run({ cpuTimeMs: 100, clientTimeoutMs: 50, ratePerSecond: 2 });

    expect(node("api-0")?.wastedCpuMs).toBeCloseTo(metrics.arrived * 100, 6);
  });

  it("drops a call that waits in a queue past the timeout instead of serving it", () => {
    // One slot, 100 ms per request and a request every 20 ms: the queue grows until the clients
    // give up, and the calls still waiting are dropped instead of being served too late.
    const { metrics, node } = run({
      cpuTimeMs: 100,
      maxConcurrency: 1,
      maxQueue: 1000,
      clientTimeoutMs: 150,
      ratePerSecond: 50,
    });

    expect(node("api-0")?.expired).toBeGreaterThan(0);
    expect(metrics.timedOut).toBeGreaterThan(0);
    expect(metrics.completed + metrics.rejected + metrics.timedOut).toBe(metrics.arrived);
    expect(metrics.maxLatencyMs).toBeLessThanOrEqual(150);
    // Only calls that were still wanted when they reached the front were served. Under this
    // overload most of those still time out while running, which is how goodput collapses.
    expect(metrics.completed).toBeGreaterThan(0);
    expect(node("api-0")?.wastedCpuMs).toBeGreaterThan(0);
  });

  it("lets orphan work finish downstream when no edge propagates the deadline", () => {
    // The client gives up at 150 ms, while api-1 is working (100 to 200 ms).
    const { metrics, node } = run({
      steps: 2,
      cpuTimeMs: 100,
      clientTimeoutMs: 150,
      ratePerSecond: 2,
    });

    expect(metrics.timedOut).toBe(metrics.arrived);
    expect(node("api-1")?.wastedCpuMs).toBeCloseTo(metrics.arrived * 100, 6);
    expect(node("api-0")?.wastedCpuMs).toBe(0);
  });

  it("cancels downstream work when the edges propagate the deadline", () => {
    const { metrics, node, result } = run({
      steps: 2,
      cpuTimeMs: 100,
      clientTimeoutMs: 150,
      ratePerSecond: 2,
      propagateDeadline: "all",
    });

    expect(metrics.timedOut).toBe(metrics.arrived);
    expect(node("api-1")?.wastedCpuMs).toBe(0);
    // The cancelled work gave its core and slot back.
    const slots = node("api-0")?.resources.find((usage) => usage.resource === "concurrency");
    expect(slots?.utilization).toBeLessThan(0.01);
    expect(result.simulatedDurationMs).toBeLessThan(10_000 + 200);
  });

  it("stops only below the first edge that carries the deadline", () => {
    // Only the edge from api-0 to api-1 propagates: api-0 finishes by itself, api-1 is cancelled.
    const { node } = run({
      steps: 2,
      cpuTimeMs: 100,
      clientTimeoutMs: 150,
      ratePerSecond: 2,
      propagateDeadline: "downstream",
    });

    expect(node("api-1")?.wastedCpuMs).toBe(0);
    expect(node("api-0")?.arrivals).toBeGreaterThan(0);
  });

  it("does not make a call over an edge that carries a deadline that already passed", () => {
    // The client gives up at 50 ms, while api-0 is still computing (0 to 100 ms): the call to
    // api-1 would be started with the deadline already past, so it is not made.
    const withPropagation = run({
      steps: 2,
      cpuTimeMs: 100,
      clientTimeoutMs: 50,
      ratePerSecond: 2,
      propagateDeadline: "downstream",
    });
    const without = run({ steps: 2, cpuTimeMs: 100, clientTimeoutMs: 50, ratePerSecond: 2 });

    expect(withPropagation.node("api-1")?.arrivals).toBe(0);
    expect(without.node("api-1")?.arrivals).toBe(without.metrics.arrived);
  });
});
