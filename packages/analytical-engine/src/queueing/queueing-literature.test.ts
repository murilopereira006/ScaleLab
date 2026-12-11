import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { solveBirthDeath } from "./birth-death-reference";
import { analyzeMM1, analyzeMMc, analyzeMMcK, calculateErlangB, calculateErlangC } from "./index";

/** Textbook Erlang B, straight from the definition with factorials (small systems only). */
function erlangBFromDefinition(servers: number, load: number): number {
  let factorial = 1;
  let sum = 0;
  let last = 0;
  for (let count = 0; count <= servers; count += 1) {
    if (count > 0) {
      factorial *= count;
    }
    last = load ** count / factorial;
    sum += last;
  }
  return last / sum;
}

describe("Erlang B against published values", () => {
  it.each([
    [1, 1, 0.5],
    [2, 1, 0.2],
    [3, 2, 4 / 19],
    [5, 3, 0.110054],
    [10, 5, 0.018385],
    [15, 10, 0.036497],
  ])("E(%s servers, %s erlangs) = %s", (servers, load, expected) => {
    expect(calculateErlangB(servers, load)).toBeCloseTo(expected, 5);
  });

  it("agrees with the definition for small systems", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 25 }),
        fc.double({ min: 0.1, max: 30, noNaN: true }),
        (servers, load) => {
          expect(calculateErlangB(servers, load)).toBeCloseTo(
            erlangBFromDefinition(servers, load),
            10,
          );
        },
      ),
    );
  });
});

describe("Erlang C against published values", () => {
  it("is 1/3 for two servers at a utilization of one half", () => {
    expect(calculateErlangC(2, 1)).toBeCloseTo(1 / 3, 12);
  });

  it("agrees with the textbook definition for small systems", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 20 }),
        fc.double({ min: 0.05, max: 0.95, noNaN: true }),
        (servers, utilization) => {
          const load = utilization * servers;
          let term = 1;
          let sumBelow = 0;
          for (let count = 0; count < servers; count += 1) {
            sumBelow += term;
            term *= load / (count + 1);
          }
          // `term` is now a^c / c!.
          const tail = term / (1 - utilization);

          expect(calculateErlangC(servers, load)).toBeCloseTo(tail / (sumBelow + tail), 10);
        },
      ),
    );
  });

  it("follows from Erlang B by C = B / (1 - rho (1 - B))", () => {
    const blocking = calculateErlangB(8, 6);

    expect(calculateErlangC(8, 6)).toBeCloseTo(blocking / (1 - 0.75 * (1 - blocking)), 12);
  });
});

describe("M/M/1 against textbook formulas", () => {
  it("gives L = rho / (1 - rho), W = 1 / (mu - lambda), Wq = rho / (mu - lambda)", () => {
    // lambda = 6 per hour, mu = 10 per hour, the standard textbook example, in seconds.
    const lambda = 6 / 3600;
    const mu = 10 / 3600;
    const metrics = analyzeMM1(lambda, mu);

    expect(metrics.meanSystemLength).toBeCloseTo(1.5, 12);
    expect(metrics.meanQueueLength).toBeCloseTo(0.9, 12);
    expect(metrics.meanResponseSeconds / 3600).toBeCloseTo(0.25, 12);
    expect(metrics.meanWaitSeconds / 3600).toBeCloseTo(0.15, 12);
  });

  it("matches the distribution of an M/M/1 queue solved as a birth-death chain", () => {
    const reference = solveBirthDeath(7, 10, 1, 4000);
    const metrics = analyzeMM1(7, 10);

    expect(metrics.meanSystemLength).toBeCloseTo(reference.meanSystemLength, 8);
    expect(metrics.meanQueueLength).toBeCloseTo(reference.meanQueueLength, 8);
  });
});

describe("M/M/c and M/M/c/K against an independent birth-death solution", () => {
  it("matches M/M/c over many configurations", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 12 }),
        fc.double({ min: 0.1, max: 0.9, noNaN: true }),
        fc.double({ min: 0.5, max: 20, noNaN: true }),
        (servers, utilization, serviceRate) => {
          const arrivalRate = utilization * servers * serviceRate;
          const reference = solveBirthDeath(arrivalRate, serviceRate, servers, 6000);
          const metrics = analyzeMMc(arrivalRate, serviceRate, servers);

          expect(metrics.meanSystemLength).toBeCloseTo(reference.meanSystemLength, 6);
          expect(metrics.meanQueueLength).toBeCloseTo(reference.meanQueueLength, 6);
        },
      ),
      { numRuns: 60 },
    );
  });

  it("matches M/M/c/K over many configurations, including overloaded ones", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 15 }),
        fc.integer({ min: 0, max: 80 }),
        fc.double({ min: 0.1, max: 2.5, noNaN: true }),
        fc.double({ min: 0.5, max: 20, noNaN: true }),
        (servers, waitingRoom, load, serviceRate) => {
          const capacity = servers + waitingRoom;
          const arrivalRate = load * servers * serviceRate;
          const reference = solveBirthDeath(arrivalRate, serviceRate, servers, capacity);
          const metrics = analyzeMMcK(arrivalRate, serviceRate, servers, capacity);

          expect(metrics.blockingProbability).toBeCloseTo(reference.blocking, 10);
          expect(metrics.meanSystemLength).toBeCloseTo(reference.meanSystemLength, 8);
          expect(metrics.meanQueueLength).toBeCloseTo(reference.meanQueueLength, 8);
        },
      ),
      { numRuns: 80 },
    );
  });
});

describe("laws every queue obeys", () => {
  it("waits less as servers are added at the same utilization (pooling)", () => {
    const waits = [1, 2, 4, 8, 16].map(
      (servers) => analyzeMMc(0.8 * servers, 1, servers).meanWaitSeconds,
    );

    expect(waits).toEqual([...waits].sort((a, b) => b - a));
  });

  it("has a wait that grows without bound as utilization approaches one", () => {
    const waits = [0.5, 0.9, 0.99, 0.999].map(
      (utilization) => analyzeMMc(utilization * 4, 1, 4).meanWaitSeconds,
    );

    expect(waits).toEqual([...waits].sort((a, b) => a - b));
    expect(waits[3]).toBeGreaterThan(100 * (waits[0] ?? 1));
  });

  it("behaves like the Erlang B loss system when there is no waiting room, at any scale", () => {
    expect(analyzeMMcK(1800, 1, 2000, 2000).blockingProbability).toBeCloseTo(
      calculateErlangB(2000, 1800),
      10,
    );
  });
});
