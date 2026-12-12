import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { buildSimulationModel } from "../model/simulation-model";
import {
  asyncInput,
  cacheAsideInput,
  chainInput,
  databaseInput,
  type ChainOptions,
} from "../testing/scenarios";
import type { DiscreteEventResult } from "./discrete-event-result";
import { Simulation, type FailureSpec } from "./simulation";
import type { SimulationInput } from "@scalelab/simulation-core";

const RUNS = { numRuns: 60 };

const chainOptions = fc.record<ChainOptions>({
  steps: fc.integer({ min: 1, max: 3 }),
  ratePerSecond: fc.integer({ min: 5, max: 200 }),
  cpuTimeMs: fc.integer({ min: 1, max: 60 }),
  cores: fc.integer({ min: 1, max: 4 }),
  maxConcurrency: fc.integer({ min: 1, max: 20 }),
  maxQueue: fc.integer({ min: 0, max: 30 }),
  downstreamMaxConcurrency: fc.integer({ min: 1, max: 20 }),
  downstreamMaxQueue: fc.integer({ min: 0, max: 30 }),
  durationMs: fc.integer({ min: 500, max: 2500 }),
  seed: fc.integer({ min: 0, max: 1_000_000 }),
  arrivalModel: fc.constantFrom("poisson", "deterministic"),
  clientTimeoutMs: fc.integer({ min: 30, max: 2000 }),
  latencyMs: fc.integer({ min: 0, max: 10 }),
  propagateDeadline: fc.constantFrom("none", "all", "downstream"),
  edgeTimeoutMs: fc.integer({ min: 20, max: 500 }),
  maxRetries: fc.integer({ min: 0, max: 3 }),
  retryBackoff: fc.constantFrom("none", "fixed", "exponential"),
  retryBackoffBaseMs: fc.integer({ min: 0, max: 40 }),
  retryJitterRatio: fc.double({ min: 0, max: 1, noNaN: true }),
  hostCores: fc.integer({ min: 1, max: 4 }),
  withLoadBalancer: fc.boolean(),
  policyEdges: fc.constantFrom("all", "first"),
});

const failureFor = (input: SimulationInput): fc.Arbitrary<readonly FailureSpec[]> =>
  fc.array(
    fc.record({
      nodeId: fc.constantFrom(...input.nodes.map((node) => node.id)),
      atMs: fc.integer({ min: 0, max: 2000 }),
      durationMs: fc.option(fc.integer({ min: 1, max: 800 }), { nil: null }),
    }),
    { maxLength: 2 },
  );

function finite(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

/** What must hold for the result of any run that was allowed to finish. */
function expectSound(simulation: Simulation, result: DiscreteEventResult): void {
  for (const requestClass of result.classes) {
    // Every request ends exactly once: no completion is counted twice, none is lost.
    expect(
      requestClass.completed + requestClass.rejected + requestClass.failed + requestClass.timedOut,
    ).toBe(requestClass.arrived);
    for (const value of [
      requestClass.arrived,
      requestClass.retries,
      requestClass.meanLatencyMs,
      requestClass.p50LatencyMs,
      requestClass.p95LatencyMs,
      requestClass.p99LatencyMs,
      requestClass.maxLatencyMs,
    ]) {
      expect(finite(value)).toBe(true);
    }
    expect(requestClass.p50LatencyMs).toBeLessThanOrEqual(requestClass.p95LatencyMs);
    expect(requestClass.p95LatencyMs).toBeLessThanOrEqual(requestClass.p99LatencyMs);
    expect(requestClass.p99LatencyMs).toBeLessThanOrEqual(requestClass.maxLatencyMs);
    expect(requestClass.meanLatencyMs).toBeLessThanOrEqual(requestClass.maxLatencyMs + 1e-9);
  }
  for (const node of result.nodes) {
    for (const value of [
      node.arrivals,
      node.rejections,
      node.refusals,
      node.expired,
      node.wastedCpuMs,
      node.meanQueueLength,
      node.peakQueueLength,
      node.downtimeMs,
      node.meanConnectionWaitMs,
      node.arrivalRatePerSecond,
    ]) {
      expect(finite(value)).toBe(true);
    }
    expect(node.rejections).toBeLessThanOrEqual(node.arrivals);
    expect(node.meanQueueLength).toBeLessThanOrEqual(node.peakQueueLength + 1e-9);
    expect(node.downtimeMs).toBeLessThanOrEqual(result.simulatedDurationMs + 1e-9);
    for (const usage of node.resources) {
      expect(finite(usage.utilization) || usage.utilization === Number.POSITIVE_INFINITY).toBe(
        true,
      );
    }
  }
  for (const path of result.asyncPaths) {
    expect(path.started).toBe(path.completed + path.failed);
    expect(path.published).toBe(path.started + path.expired + path.backlogAtEnd);
    expect(path.meanWaitMs).toBeGreaterThanOrEqual(0);
    expect(path.meanSojournMs).toBeGreaterThanOrEqual(0);
  }
  expect(result.eventsProcessed).toBeGreaterThanOrEqual(result.classes[0]?.arrived ?? 0);
  // Whatever the run did, it gave everything back.
  expect(simulation.heldResources()).toBe(0);
}

function runAndCheck(input: SimulationInput, failures: readonly FailureSpec[] = []): void {
  const simulation = new Simulation(buildSimulationModel(input), { failures });
  expectSound(simulation, simulation.run());
}

describe("simulation invariants", () => {
  it("holds for chains with queues, timeouts, retries, hosts and load balancers", () => {
    fc.assert(
      fc.property(chainOptions, (options) => {
        runAndCheck(chainInput(options));
      }),
      RUNS,
    );
  });

  it("holds when nodes fail and recover", () => {
    fc.assert(
      fc.property(
        chainOptions.chain((options) =>
          failureFor(chainInput(options)).map((failures) => ({ options, failures })),
        ),
        ({ options, failures }) => {
          runAndCheck(chainInput(options), failures);
        },
      ),
      RUNS,
    );
  });

  // Three simulations for each of the generated cases: about 1.3 to 2.6 s on a free machine.
  it("holds for caches, databases and message queues", { timeout: 20_000 }, () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 5, max: 150 }),
        fc.integer({ min: 1, max: 6 }),
        fc.integer({ min: 0, max: 8 }),
        fc.integer({ min: 1, max: 6 }),
        (seed, rate, connections, operations, workers) => {
          runAndCheck(cacheAsideInput({ seed, ratePerSecond: rate, durationMs: 1500 }));
          runAndCheck(
            databaseInput({
              seed,
              arrivalModel: "poisson",
              ratePerSecond: rate,
              maxConnections: connections,
              diskOperations: operations,
              holdMs: 15,
              durationMs: 1500,
            }),
          );
          runAndCheck(
            asyncInput({
              seed,
              arrivalModel: "poisson",
              ratePerSecond: rate,
              workerConcurrency: workers,
              maxMessages: 20,
              retentionMs: 400,
              jobCpuTimeMs: 40,
              durationMs: 1500,
            }),
            [{ nodeId: "worker", atMs: 500, durationMs: 300 }],
          );
        },
      ),
      RUNS,
    );
  });
});
