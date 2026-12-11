import { describe, expect, it } from "vitest";
import { chainInput, type ChainOptions } from "../testing/scenarios";
import { buildSimulationModel } from "../model/simulation-model";
import { runDiscreteEventSimulation } from "./discrete-event-engine";
import { Simulation } from "./simulation";

const constant = { serviceTime: { kind: "constant" } } as const;

function run(options: ChainOptions) {
  const result = runDiscreteEventSimulation(
    chainInput({ arrivalModel: "deterministic", ...options }),
    constant,
  );
  const metrics = result.classes[0];
  if (metrics === undefined) {
    throw new Error("The result has no classes.");
  }
  const node = (id: string) => result.nodes.find((entry) => entry.nodeId === id);
  return { result, metrics, node };
}

/** One request, arriving at 1000 ms, against a server that is slower than the edge timeout. */
const slowServer: ChainOptions = {
  ratePerSecond: 1,
  durationMs: 1000,
  cpuTimeMs: 100,
  cores: 4,
  edgeTimeoutMs: 30,
  maxRetries: 2,
};

describe("retries after a timeout", () => {
  it("makes as many attempts as the edge allows and then fails the request", () => {
    const { metrics, node } = run({ ...slowServer, ratePerSecond: 2, durationMs: 5000 });

    expect(metrics.failed).toBe(metrics.arrived);
    expect(metrics.retries).toBe(2 * metrics.arrived);
    expect(metrics.completed).toBe(0);
    expect(node("api-0")?.arrivals).toBe(3 * metrics.arrived);
    // Every attempt kept running after the caller gave up on it.
    expect(node("api-0")?.wastedCpuMs).toBeCloseTo(3 * 100 * metrics.arrived, 6);
  });

  it("waits the configured backoff between attempts", () => {
    const lastWorkEnds = (options: ChainOptions) =>
      run({ ...slowServer, ...options }).result.simulatedDurationMs - 1000;

    // Attempts start at 0 and every 30 ms plus the backoff; the last one ends 100 ms later.
    expect(lastWorkEnds({ retryBackoff: "none" })).toBeCloseTo(60 + 100, 6);
    expect(lastWorkEnds({ retryBackoff: "fixed", retryBackoffBaseMs: 20 })).toBeCloseTo(
      100 + 100,
      6,
    );
    // 20 ms after the first failure, 40 ms after the second: starts at 0, 50 and 120.
    expect(lastWorkEnds({ retryBackoff: "exponential", retryBackoffBaseMs: 20 })).toBeCloseTo(
      120 + 100,
      6,
    );
  });

  it("spreads the backoff with jitter, reproducibly for a seed", () => {
    const options = {
      ...slowServer,
      maxRetries: 1,
      retryBackoff: "fixed",
      retryBackoffBaseMs: 100,
      retryJitterRatio: 0.5,
    } as const;
    const first = run({ ...options, seed: 3 }).result.simulatedDurationMs;

    // The retry starts 30 ms plus a backoff between 50 and 100 ms, then runs for 100 ms.
    expect(first - 1000).toBeGreaterThanOrEqual(30 + 50 + 100);
    expect(first - 1000).toBeLessThanOrEqual(30 + 100 + 100);
    expect(run({ ...options, seed: 3 }).result.simulatedDurationMs).toBe(first);
    expect(run({ ...options, seed: 4 }).result.simulatedDurationMs).not.toBe(first);
  });

  it("stops retrying once the client has given up", () => {
    const { metrics } = run({
      ...slowServer,
      maxRetries: 5,
      clientTimeoutMs: 40,
      ratePerSecond: 2,
      durationMs: 5000,
    });

    expect(metrics.timedOut).toBe(metrics.arrived);
    expect(metrics.failed).toBe(0);
    // Attempt 0 times out at 30 ms and attempt 1 starts; the client leaves at 40 ms.
    expect(metrics.retries).toBe(metrics.arrived);
  });
});

describe("retries after a rejection", () => {
  const overloaded: ChainOptions = {
    ratePerSecond: 100,
    cpuTimeMs: 20,
    cores: 4,
    maxConcurrency: 1,
    maxQueue: 0,
    durationMs: 5000,
  };

  it("recovers requests that a later attempt can serve, within the limit", () => {
    const without = run(overloaded);
    const withRetries = run({
      ...overloaded,
      maxRetries: 3,
      retryBackoff: "fixed",
      retryBackoffBaseMs: 25,
    });

    expect(without.metrics.retries).toBe(0);
    expect(withRetries.metrics.completed).toBeGreaterThan(without.metrics.completed);
    expect(withRetries.metrics.retries).toBeLessThanOrEqual(3 * withRetries.metrics.arrived);
    for (const { metrics } of [without, withRetries]) {
      expect(metrics.completed + metrics.rejected + metrics.failed + metrics.timedOut).toBe(
        metrics.arrived,
      );
    }
  });

  it("retries the whole call when something downstream turns it away", () => {
    const base: ChainOptions = {
      steps: 2,
      ratePerSecond: 100,
      cpuTimeMs: 20,
      cores: 16,
      downstreamMaxConcurrency: 1,
      downstreamMaxQueue: 0,
      durationMs: 5000,
      policyEdges: "first",
    };
    const without = run(base);
    const withRetries = run({
      ...base,
      maxRetries: 3,
      retryBackoff: "fixed",
      retryBackoffBaseMs: 25,
    });

    expect(without.node("api-1")?.rejections).toBeGreaterThan(0);
    expect(withRetries.metrics.retries).toBeGreaterThan(0);
    expect(withRetries.metrics.completed).toBeGreaterThan(without.metrics.completed);
    // The slots of the caller are given back at every failure.
    const slots = withRetries
      .node("api-0")
      ?.resources.find((usage) => usage.resource === "concurrency");
    expect(slots?.demand).toBeLessThan(10);
  });
});

describe("orphan work after an edge timeout", () => {
  it("lets an orphan caller hear back from its own callees and give its slot back", () => {
    // The client edge gives up at 30 ms, while api-0 is still computing (50 ms): everything api-0
    // does afterwards, including the call to api-1, is orphan work that must still finish.
    const simulation = new Simulation(
      buildSimulationModel(
        chainInput({
          steps: 2,
          ratePerSecond: 5,
          cpuTimeMs: 50,
          cores: 4,
          edgeTimeoutMs: 30,
          policyEdges: "first",
          durationMs: 2000,
          arrivalModel: "deterministic",
        }),
      ),
      { serviceTime: { kind: "constant" } },
    );

    const result = simulation.run();

    expect(result.classes[0]?.failed).toBe(result.classes[0]?.arrived);
    expect(result.nodes.find((node) => node.nodeId === "api-1")?.arrivals).toBe(
      result.classes[0]?.arrived,
    );
    expect(simulation.heldResources()).toBe(0);
  });
});
