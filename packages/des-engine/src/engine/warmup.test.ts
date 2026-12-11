import { ValidationError, type SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { chainInput } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";

const withWarmup = (input: SimulationInput, warmupMs: number): SimulationInput => ({
  ...input,
  warmupMs,
});
const cpuUtilization = (input: SimulationInput) =>
  runDiscreteEventSimulation(input, { serviceTime: { kind: "constant" } })
    .nodes.find((node) => node.nodeId === "api-0")
    ?.resources.find((usage) => usage.resource === "cpu")?.utilization ?? 0;

describe("warm-up", () => {
  const base = chainInput({
    ratePerSecond: 100,
    durationMs: 10_000,
    cpuTimeMs: 5,
    arrivalModel: "deterministic",
  });

  it("does not change a run that has none", () => {
    expect(runDiscreteEventSimulation(withWarmup(base, 0))).toEqual(
      runDiscreteEventSimulation(base),
    );
  });

  it("leaves the requests that arrive during it out of the classes", () => {
    const whole = runDiscreteEventSimulation(base).classes[0];
    const measured = runDiscreteEventSimulation(withWarmup(base, 4000)).classes[0];

    expect(whole?.arrived).toBeGreaterThan(950);
    // Requests from 4 s to 10 s: 600 of the 1000.
    expect(measured?.arrived).toBeGreaterThan(590);
    expect(measured?.arrived).toBeLessThan(610);
    expect((measured?.completed ?? 0) + (measured?.rejected ?? 0)).toBe(measured?.arrived);
    expect(measured?.arrivalRatePerSecond).toBeCloseTo(100, 0);
  });

  it("measures the use of resources from the end of the warm-up on", () => {
    // Nothing arrives for the first 5 s, then 100 requests per second of 5 ms: half a core.
    const spike = chainInput({
      cpuTimeMs: 5,
      durationMs: 10_000,
      arrivalModel: "deterministic",
      profile: {
        kind: "spike",
        baseRequestsPerSecond: 0,
        peakRequestsPerSecond: 100,
        spikeStartMs: 5000,
        spikeDurationMs: 5000,
      },
    });

    expect(cpuUtilization(spike)).toBeGreaterThan(0.23);
    expect(cpuUtilization(spike)).toBeLessThan(0.27);
    expect(cpuUtilization(withWarmup(spike, 5000))).toBeGreaterThan(0.48);
    expect(cpuUtilization(withWarmup(spike, 5000))).toBeLessThan(0.52);
  });

  it("takes the empty start out of the latency of a loaded queue", () => {
    const loaded = (seed: number) =>
      chainInput({ seed, ratePerSecond: 90, cpuTimeMs: 10, durationMs: 20_000 });
    const mean = (warmupMs: number) => {
      const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
      return (
        seeds.reduce(
          (sum, seed) =>
            sum +
            (runDiscreteEventSimulation(withWarmup(loaded(seed), warmupMs)).classes[0]
              ?.meanLatencyMs ?? 0),
          0,
        ) / seeds.length
      );
    };

    // The system starts empty, so the first seconds are faster than the steady state.
    expect(mean(5000)).toBeGreaterThan(mean(0));
  });

  it("must end before the workload does", () => {
    expect(() => runDiscreteEventSimulation(withWarmup(base, 10_000))).toThrow(ValidationError);
    expect(() => runDiscreteEventSimulation(withWarmup(base, 99_999))).toThrow(ValidationError);
  });
});
