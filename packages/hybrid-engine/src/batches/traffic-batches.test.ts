import { calculateExpectedRequests, type SimulationInput } from "@scalelab/simulation-core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createTrafficBatches } from "./traffic-batches";

const base = { name: "N", hostId: null, resourceLimits: {} } as const;

function input(
  profile: SimulationInput["workload"]["profile"],
  durationMs = 10_000,
  weights: readonly [number, number] = [3, 1],
): SimulationInput {
  const step = (nodeId: string) => ({
    nodeId: nodeId as never,
    cpuTimeMs: 1,
    diskIops: 0,
    connectionHoldTimeMs: 0,
  });
  return {
    nodes: [{ ...base, id: "client", kind: "traffic-generator" }],
    edges: [],
    requestClasses: [
      { id: "a" as never, name: "A", clientTimeoutMs: 1000, steps: [step("client")] },
      { id: "b" as never, name: "B", clientTimeoutMs: 1000, steps: [step("client")] },
    ],
    workload: {
      profile,
      durationMs,
      classMix: [
        { requestClassId: "a" as never, weight: weights[0] },
        { requestClassId: "b" as never, weight: weights[1] },
      ],
      arrivalModel: "poisson",
    },
    seed: 1,
  };
}

describe("createTrafficBatches", () => {
  it("cuts the run into windows that cover it exactly once", () => {
    const batches = createTrafficBatches(input({ kind: "constant", requestsPerSecond: 100 }), 300);

    expect(batches).toHaveLength(34);
    expect(batches[0]?.startMs).toBe(0);
    expect(batches.at(-1)?.endMs).toBe(10_000);
    batches.slice(1).forEach((batch, index) => {
      expect(batch.startMs).toBe(batches[index]?.endMs);
    });
  });

  it("counts the requests of a constant rate and shares them by weight", () => {
    const [first] = createTrafficBatches(input({ kind: "constant", requestsPerSecond: 100 }), 1000);

    expect(first?.totalRequests).toBeCloseTo(100, 9);
    expect(first?.classes.map((entry) => entry.requests)).toEqual([75, 25]);
  });

  it("follows a ramp, a spike and a burst, and always adds up to the expected total", () => {
    const profiles = [
      { kind: "ramp", startRequestsPerSecond: 10, endRequestsPerSecond: 400 },
      {
        kind: "spike",
        baseRequestsPerSecond: 50,
        peakRequestsPerSecond: 900,
        spikeStartMs: 3000,
        spikeDurationMs: 1500,
      },
      {
        kind: "burst",
        baseRequestsPerSecond: 20,
        burstRequestsPerSecond: 500,
        burstPeriodMs: 2000,
        burstDurationMs: 300,
      },
    ] as const;
    for (const profile of profiles) {
      const batches = createTrafficBatches(input(profile), 250);
      const total = batches.reduce((sum, batch) => sum + batch.totalRequests, 0);

      expect(total).toBeCloseTo(calculateExpectedRequests(profile, 10_000), 6);
    }
  });

  it("adds up to the expected total for any step size", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 4000 }), (stepMs) => {
        const profile = {
          kind: "ramp",
          startRequestsPerSecond: 5,
          endRequestsPerSecond: 95,
        } as const;
        const total = createTrafficBatches(input(profile), stepMs).reduce(
          (sum, batch) => sum + batch.totalRequests,
          0,
        );

        expect(total).toBeCloseTo(calculateExpectedRequests(profile, 10_000), 6);
      }),
    );
  });

  it("refuses a step that is not positive", () => {
    for (const stepMs of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        createTrafficBatches(input({ kind: "constant", requestsPerSecond: 1 }), stepMs),
      ).toThrow();
    }
  });
});
