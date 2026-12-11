import type { SimulationInput } from "@scalelab/simulation-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { asyncInput, cacheAsideInput, chainInput, databaseInput } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";
import type { SimulationOptions } from "./simulation";

/** Scenarios that between them use every part of the engine, with random arrivals and services. */
const scenarios: readonly { name: string; input: (seed: number) => SimulationInput }[] = [
  {
    name: "a chain with timeouts, retries, jitter and a shared host",
    input: (seed) =>
      chainInput({
        seed,
        steps: 3,
        ratePerSecond: 80,
        durationMs: 5000,
        cpuTimeMs: 20,
        cores: 2,
        hostCores: 3,
        maxConcurrency: 8,
        maxQueue: 20,
        edgeTimeoutMs: 120,
        maxRetries: 2,
        retryBackoff: "exponential",
        retryBackoffBaseMs: 10,
        retryJitterRatio: 0.5,
        clientTimeoutMs: 400,
        latencyMs: 2,
      }),
  },
  { name: "cache-aside", input: (seed) => cacheAsideInput({ seed, durationMs: 5000 }) },
  {
    name: "a database with a small pool and a disk",
    input: (seed) =>
      databaseInput({
        seed,
        arrivalModel: "poisson",
        ratePerSecond: 120,
        maxConnections: 3,
        holdMs: 20,
        diskOperations: 3,
        durationMs: 5000,
      }),
  },
  {
    name: "asynchronous jobs behind a queue",
    input: (seed) =>
      asyncInput({ seed, arrivalModel: "poisson", ratePerSecond: 60, durationMs: 5000 }),
  },
];

const failures: SimulationOptions["failures"] = [{ nodeId: "api-0", atMs: 1500, durationMs: 400 }];

afterEach(() => {
  vi.restoreAllMocks();
});

describe("determinism", () => {
  for (const scenario of scenarios) {
    it(`gives the same result for the same seed: ${scenario.name}`, () => {
      const input = scenario.input(11);

      expect(runDiscreteEventSimulation(input)).toEqual(runDiscreteEventSimulation(input));
    });

    it(`gives another result for another seed: ${scenario.name}`, () => {
      const first = runDiscreteEventSimulation(scenario.input(1));
      const second = runDiscreteEventSimulation(scenario.input(2));

      expect(first.classes).not.toEqual(second.classes);
    });
  }

  it("reproduces failures too", () => {
    const input = scenarios[0]?.input(3);
    if (input === undefined) {
      throw new Error("No scenario.");
    }

    expect(runDiscreteEventSimulation(input, { failures })).toEqual(
      runDiscreteEventSimulation(input, { failures }),
    );
  });

  it("does not depend on how often it checks for a cancellation (the pace of playback)", () => {
    const input = scenarios[0]?.input(5);
    if (input === undefined) {
      throw new Error("No scenario.");
    }
    const baseline = runDiscreteEventSimulation(input);

    for (const cancelCheckIntervalEvents of [1, 7, 1000, 1_000_000]) {
      expect(
        runDiscreteEventSimulation(input, { cancelCheckIntervalEvents, shouldCancel: () => false }),
      ).toEqual(baseline);
    }
  });

  it("does not read the clock or Math.random (the package has no access to other clocks by type)", () => {
    const input = scenarios[0]?.input(8);
    if (input === undefined) {
      throw new Error("No scenario.");
    }
    const baseline = runDiscreteEventSimulation(input);
    const dateNow = vi.spyOn(Date, "now").mockImplementation(() => {
      throw new Error("The engine read the wall clock.");
    });
    const random = vi.spyOn(Math, "random").mockImplementation(() => {
      throw new Error("The engine used Math.random.");
    });

    expect(runDiscreteEventSimulation(input)).toEqual(baseline);
    expect(dateNow).not.toHaveBeenCalled();
    expect(random).not.toHaveBeenCalled();
  });

  it("is not affected by other runs before it", () => {
    const [first, second] = scenarios;
    if (first === undefined || second === undefined) {
      throw new Error("No scenarios.");
    }
    const alone = runDiscreteEventSimulation(first.input(4));

    runDiscreteEventSimulation(second.input(9));

    expect(runDiscreteEventSimulation(first.input(4))).toEqual(alone);
  });
});
