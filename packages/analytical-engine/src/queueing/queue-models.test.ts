import { ExecutionError } from "@scalelab/simulation-core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { analyzeMM1, analyzeMMc, analyzeMMcK, calculateErlangB, calculateErlangC } from "./index";

describe("M/M/1", () => {
  it("matches the closed formulas", () => {
    const metrics = analyzeMM1(8, 10);

    expect(metrics.utilization).toBeCloseTo(0.8, 12);
    expect(metrics.meanSystemLength).toBeCloseTo(4, 10);
    expect(metrics.meanQueueLength).toBeCloseTo(3.2, 10);
    expect(metrics.meanResponseSeconds).toBeCloseTo(0.5, 10);
    expect(metrics.meanWaitSeconds).toBeCloseTo(0.4, 10);
    expect(metrics.waitingProbability).toBeCloseTo(0.8, 10);
  });

  it("reports an overloaded queue as unstable instead of a negative time", () => {
    const metrics = analyzeMM1(12, 10);

    expect(metrics.isStable).toBe(false);
    expect(metrics.meanWaitSeconds).toBe(Number.POSITIVE_INFINITY);
    expect(metrics.throughput).toBe(10);
  });

  it("is unstable exactly at a utilization of one", () => {
    expect(analyzeMM1(10, 10).isStable).toBe(false);
  });
});

describe("Erlang formulas", () => {
  it("gives the classic Erlang B value for 10 erlangs on 15 servers", () => {
    expect(calculateErlangB(15, 10)).toBeCloseTo(0.0364969, 6);
  });

  it("reduces to the utilization for one server (Erlang C of M/M/1)", () => {
    expect(calculateErlangC(1, 0.6)).toBeCloseTo(0.6, 12);
  });

  it("stays finite for thousands of servers", () => {
    const blocking = calculateErlangB(5000, 4900);

    expect(Number.isFinite(blocking)).toBe(true);
    expect(blocking).toBeGreaterThan(0);
    expect(blocking).toBeLessThan(1);
  });

  it("rejects an Erlang C system that cannot be stable", () => {
    expect(() => calculateErlangC(2, 2)).toThrow(RangeError);
  });
});

describe("M/M/c", () => {
  it("trades waiting for service time: with the same total capacity, many slow servers wait less but respond slower", () => {
    const oneFast = analyzeMMc(8, 10, 1);
    const twoSlow = analyzeMMc(8, 5, 2);

    expect(twoSlow.meanWaitSeconds).toBeLessThan(oneFast.meanWaitSeconds);
    expect(oneFast.meanResponseSeconds).toBeLessThan(twoSlow.meanResponseSeconds);
  });

  it("satisfies Little's law in the system and in the queue", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 40 }),
        fc.double({ min: 0.05, max: 0.97, noNaN: true }),
        fc.double({ min: 0.1, max: 100, noNaN: true }),
        (servers, utilization, serviceRate) => {
          const arrivalRate = utilization * servers * serviceRate;
          const metrics = analyzeMMc(arrivalRate, serviceRate, servers);

          expect(metrics.meanSystemLength).toBeCloseTo(
            arrivalRate * metrics.meanResponseSeconds,
            6,
          );
          expect(metrics.meanQueueLength).toBeCloseTo(arrivalRate * metrics.meanWaitSeconds, 6);
        },
      ),
    );
  });

  it("has no waiting without arrivals", () => {
    const metrics = analyzeMMc(0, 5, 3);

    expect(metrics.meanWaitSeconds).toBe(0);
    expect(metrics.utilization).toBe(0);
  });

  it("rejects invalid parameters", () => {
    expect(() => analyzeMMc(-1, 1, 1)).toThrow(RangeError);
    expect(() => analyzeMMc(1, 0, 1)).toThrow(RangeError);
    expect(() => analyzeMMc(1, 1, 0)).toThrow(RangeError);
    expect(() => analyzeMMc(1, 1, 1.5)).toThrow(RangeError);
  });
});

describe("M/M/c/K", () => {
  it("is the Erlang B loss system when there is no waiting room", () => {
    const metrics = analyzeMMcK(10, 1, 15, 15);

    expect(metrics.blockingProbability).toBeCloseTo(calculateErlangB(15, 10), 10);
    expect(metrics.meanQueueLength).toBeCloseTo(0, 12);
  });

  it("matches the M/M/1/K formula for the blocking probability", () => {
    // P_K = (1 - rho) * rho^K / (1 - rho^(K+1)) for M/M/1/K.
    const rho = 0.8;
    const capacity = 5;
    const expected = ((1 - rho) * rho ** capacity) / (1 - rho ** (capacity + 1));

    expect(analyzeMMcK(8, 10, 1, capacity).blockingProbability).toBeCloseTo(expected, 12);
  });

  it("handles an overloaded finite queue, rejecting the excess", () => {
    const metrics = analyzeMMcK(20, 10, 1, 10);

    expect(metrics.isStable).toBe(true);
    expect(metrics.blockingProbability).toBeGreaterThan(0.45);
    expect(metrics.throughput).toBeLessThanOrEqual(10);
    expect(metrics.utilization).toBeLessThanOrEqual(1);
  });

  it("converges to M/M/c as the waiting room grows", () => {
    const infinite = analyzeMMc(8, 3, 4);
    const finite = analyzeMMcK(8, 3, 4, 400);

    expect(finite.meanResponseSeconds).toBeCloseTo(infinite.meanResponseSeconds, 8);
    expect(finite.blockingProbability).toBeLessThan(1e-12);
  });

  it("blocks less when the waiting room is larger", () => {
    const blocking = [5, 10, 20, 40].map(
      (capacity) => analyzeMMcK(9, 10, 1, capacity).blockingProbability,
    );

    expect(blocking).toEqual([...blocking].sort((a, b) => b - a));
  });

  it("satisfies Little's law for the accepted flow", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 30 }),
        fc.integer({ min: 0, max: 60 }),
        fc.double({ min: 0.1, max: 3, noNaN: true }),
        (servers, waitingRoom, load) => {
          const metrics = analyzeMMcK(load * servers, 1, servers, servers + waitingRoom);

          expect(metrics.meanSystemLength).toBeCloseTo(
            metrics.throughput * metrics.meanResponseSeconds,
            6,
          );
          expect(metrics.blockingProbability).toBeGreaterThanOrEqual(0);
          expect(metrics.blockingProbability).toBeLessThanOrEqual(1);
        },
      ),
    );
  });

  it("does not overflow with thousands of servers", () => {
    const metrics = analyzeMMcK(9000, 1, 10_000, 12_000);

    expect(Number.isFinite(metrics.meanResponseSeconds)).toBe(true);
    expect(metrics.blockingProbability).toBeLessThan(1e-6);
  });

  it("has no blocking or wait without arrivals", () => {
    const metrics = analyzeMMcK(0, 5, 2, 10);

    expect(metrics.blockingProbability).toBe(0);
    expect(metrics.meanResponseSeconds).toBeCloseTo(0.2, 12);
  });

  it("refuses a model larger than the limit and a capacity below the servers", () => {
    expect(() => analyzeMMcK(1, 1, 1, 5_000_000)).toThrow(ExecutionError);
    expect(() => analyzeMMcK(1, 1, 4, 3)).toThrow(RangeError);
  });
});
