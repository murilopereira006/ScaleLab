import { RandomStreams } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { buildSimulationModel } from "../model/simulation-model";
import { createArrivalSources } from "../sources/arrival-sources";
import { cacheAsideInput, chainInput, type ChainOptions } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";

const arrivalsOf = (options: ChainOptions) =>
  createArrivalSources(
    buildSimulationModel(chainInput(options)),
    new RandomStreams(options.seed ?? 1),
  )[0]?.timesMs;

describe("common random numbers", () => {
  it("keeps the arrivals when the architecture changes", () => {
    const seed = 21;
    const reference = arrivalsOf({ seed, steps: 1 });

    expect(reference?.length).toBeGreaterThan(100);
    for (const changed of [
      { steps: 2 },
      { steps: 4, cores: 8 },
      { steps: 1, hostCores: 2 },
      { steps: 1, withLoadBalancer: true, latencyMs: 5 },
      { steps: 1, maxConcurrency: 1, maxQueue: 0, cpuTimeMs: 500 },
    ]) {
      expect(arrivalsOf({ seed, ...changed })).toEqual(reference);
    }
  });

  it("brings the same number of requests into every variant of an architecture", () => {
    const seed = 6;
    const arrived = [
      chainInput({ seed, steps: 1 }),
      chainInput({ seed, steps: 3, cores: 4 }),
      chainInput({ seed, steps: 2, maxConcurrency: 1, maxQueue: 0, maxRetries: 3 }),
    ].map((input) => runDiscreteEventSimulation(input).classes[0]?.arrived);

    expect(new Set(arrived).size).toBe(1);
    expect(arrived[0]).toBeGreaterThan(100);
  });

  it("changes the arrivals only when the seed changes", () => {
    expect(arrivalsOf({ seed: 1 })).not.toEqual(arrivalsOf({ seed: 2 }));
  });

  it("does not change what a node draws because of what happens downstream", () => {
    const cpuBusyMs = (steps: number) => {
      const result = runDiscreteEventSimulation(
        chainInput({ seed: 4, steps, cores: 16, cpuTimeMs: 20 }),
      );
      const cpu = result.nodes
        .find((node) => node.nodeId === "api-0")
        ?.resources.find((usage) => usage.resource === "cpu");
      return (cpu?.demand ?? 0) * result.simulatedDurationMs;
    };

    // The first server draws the same service times whatever comes after it, so it works for the
    // same total time (the average over the run differs only because the runs last differently).
    expect(cpuBusyMs(3)).toBeCloseTo(cpuBusyMs(1), 6);
  });

  it("keeps the arrivals of a cache-aside scenario when the cache size changes", () => {
    const arrived = [10, 100, 500].map(
      (itemCapacity) =>
        runDiscreteEventSimulation(cacheAsideInput({ seed: 5, itemCapacity, durationMs: 5000 }))
          .classes[0]?.arrived,
    );

    expect(new Set(arrived).size).toBe(1);
  });

  it("makes the comparison of two architectures less noisy than independent runs", () => {
    // The same arrivals meet a one-core and a two-core server: the difference in latency is
    // far less variable than when each architecture sees arrivals of its own.
    const latency = (seed: number, cores: number) =>
      runDiscreteEventSimulation(
        chainInput({ seed, cores, ratePerSecond: 70, cpuTimeMs: 10, durationMs: 4000 }),
      ).classes[0]?.meanLatencyMs ?? 0;
    const seeds = Array.from({ length: 30 }, (_, index) => index + 1);
    const variance = (values: readonly number[]) => {
      const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
      return values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1);
    };

    const paired = variance(seeds.map((seed) => latency(seed, 1) - latency(seed, 2)));
    const independent = variance(seeds.map((seed) => latency(seed, 1) - latency(seed + 1000, 2)));

    expect(paired).toBeLessThan(independent);
  });
});
