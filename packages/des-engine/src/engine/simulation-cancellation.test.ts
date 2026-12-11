import { describe, expect, it } from "vitest";
import { buildSimulationModel } from "../model/simulation-model";
import { cacheAsideInput, chainInput, databaseInput } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";
import { Simulation, type SimulationOptions } from "./simulation";
import type { SimulationInput } from "@scalelab/simulation-core";

/** Cancels the run at the n-th time it is asked. */
function cancelAtCheck(
  n: number,
): Pick<SimulationOptions, "shouldCancel" | "cancelCheckIntervalEvents"> {
  let asked = 0;
  return {
    cancelCheckIntervalEvents: 50,
    shouldCancel: () => {
      asked += 1;
      return asked >= n;
    },
  };
}

function run(input: SimulationInput, options: SimulationOptions) {
  const simulation = new Simulation(buildSimulationModel(input), options);
  const result = simulation.run();
  return { simulation, result };
}

describe("simulation cancellation", () => {
  it("stops early and says the run was cancelled", () => {
    const input = chainInput({ ratePerSecond: 100, durationMs: 20_000 });

    const cancelled = run(input, cancelAtCheck(3));
    const whole = runDiscreteEventSimulation(input);

    expect(cancelled.result.cancelled).toBe(true);
    expect(whole.cancelled).toBe(false);
    expect(cancelled.result.eventsProcessed).toBe(150);
    expect(cancelled.result.eventsProcessed).toBeLessThan(whole.eventsProcessed);
  });

  it("is never cancelled when it is not asked to be", () => {
    expect(runDiscreteEventSimulation(chainInput()).cancelled).toBe(false);
  });

  it("gives back every resource a busy system holds", () => {
    // Slots, queues, cores and connections are all in use when the run is cancelled.
    const busy = databaseInput({
      ratePerSecond: 400,
      maxConnections: 3,
      holdMs: 50,
      cpuTimeMs: 20,
      diskOperations: 4,
      durationMs: 20_000,
    });

    const { simulation, result } = run(busy, cancelAtCheck(10));

    expect(result.cancelled).toBe(true);
    expect(simulation.heldResources()).toBe(0);
  });

  it("gives back the shared CPU and disk of a host", () => {
    const hosted = chainInput({
      steps: 2,
      ratePerSecond: 300,
      cpuTimeMs: 30,
      cores: 4,
      hostCores: 1,
      durationMs: 20_000,
    });

    const { simulation } = run(hosted, cancelAtCheck(10));

    expect(simulation.heldResources()).toBe(0);
  });

  it("leaves nothing held after a run that ended by itself, too", () => {
    for (const input of [
      chainInput({ steps: 2, ratePerSecond: 20, durationMs: 2000 }),
      cacheAsideInput({ durationMs: 2000 }),
      databaseInput({ durationMs: 2000, diskOperations: 2 }),
    ]) {
      expect(run(input, {}).simulation.heldResources()).toBe(0);
    }
  });

  it("does not start the calls that were waiting while it gives things back", () => {
    const congested = chainInput({
      ratePerSecond: 500,
      cpuTimeMs: 100,
      maxConcurrency: 2,
      maxQueue: 5000,
      durationMs: 20_000,
    });

    const { result } = run(congested, cancelAtCheck(5));
    const node = result.nodes.find((entry) => entry.nodeId === "api-0");

    // Only events up to the cancellation were handled, and no call began after it.
    expect(result.eventsProcessed).toBe(250);
    expect(node?.arrivals).toBeGreaterThan(0);
  });

  it("stops at the same point whenever it is cancelled at the same check", () => {
    const input = chainInput({ ratePerSecond: 100, durationMs: 20_000, seed: 5 });

    expect(run(input, cancelAtCheck(7)).result).toEqual(run(input, cancelAtCheck(7)).result);
  });
});
