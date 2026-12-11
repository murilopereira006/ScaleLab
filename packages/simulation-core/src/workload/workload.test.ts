import { ExecutionError, type WorkloadProfile } from "@scalelab/domain";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { RandomStream } from "../random";
import {
  calculateExpectedRequests,
  calculateMeanRate,
  calculatePeakRate,
  calculateRateAt,
  generateArrivalTimes,
} from "./index";

const constant = (requestsPerSecond: number): WorkloadProfile => ({
  kind: "constant",
  requestsPerSecond,
});
const ramp: WorkloadProfile = {
  kind: "ramp",
  startRequestsPerSecond: 100,
  endRequestsPerSecond: 500,
};
const spike: WorkloadProfile = {
  kind: "spike",
  baseRequestsPerSecond: 50,
  peakRequestsPerSecond: 400,
  spikeStartMs: 20_000,
  spikeDurationMs: 10_000,
};
const burst: WorkloadProfile = {
  kind: "burst",
  baseRequestsPerSecond: 20,
  burstRequestsPerSecond: 220,
  burstPeriodMs: 10_000,
  burstDurationMs: 2000,
};
const DURATION_MS = 60_000;

const arrivals = (
  profile: WorkloadProfile,
  seed: number,
  model: "poisson" | "deterministic" = "poisson",
) =>
  generateArrivalTimes({
    profile,
    durationMs: DURATION_MS,
    model,
    stream: new RandomStream(seed, "arrivals"),
  });

describe("rate functions", () => {
  it("evaluates every profile at a moment in time", () => {
    expect(calculateRateAt(constant(100), DURATION_MS, 1000)).toBe(100);
    expect(calculateRateAt(ramp, DURATION_MS, 30_000)).toBe(300);
    expect(calculateRateAt(spike, DURATION_MS, 25_000)).toBe(400);
    expect(calculateRateAt(spike, DURATION_MS, 5000)).toBe(50);
    expect(calculateRateAt(burst, DURATION_MS, 1000)).toBe(220);
    expect(calculateRateAt(burst, DURATION_MS, 5000)).toBe(20);
    expect(calculateRateAt(burst, DURATION_MS, 11_000)).toBe(220);
  });

  it("is zero outside the workload", () => {
    expect(calculateRateAt(constant(100), DURATION_MS, -1)).toBe(0);
    expect(calculateRateAt(constant(100), DURATION_MS, DURATION_MS)).toBe(0);
  });

  it("finds the peak of every profile", () => {
    expect(calculatePeakRate(constant(100), DURATION_MS)).toBe(100);
    expect(calculatePeakRate(ramp, DURATION_MS)).toBe(500);
    expect(calculatePeakRate({ ...ramp, startRequestsPerSecond: 900 }, DURATION_MS)).toBe(900);
    expect(calculatePeakRate(spike, DURATION_MS)).toBe(400);
    expect(calculatePeakRate(burst, DURATION_MS)).toBe(220);
  });

  it("computes the expected number of requests exactly", () => {
    expect(calculateExpectedRequests(constant(100), DURATION_MS)).toBe(6000);
    expect(calculateExpectedRequests(ramp, DURATION_MS)).toBe(18_000);
    expect(calculateExpectedRequests(spike, DURATION_MS)).toBe(50 * 50 + 400 * 10);
    // Six periods of 10 s, each with 2 s at 220/s and 8 s at 20/s.
    expect(calculateExpectedRequests(burst, DURATION_MS)).toBe(6 * (2 * 220 + 8 * 20));
  });

  it("derives the mean rate from the expected requests", () => {
    expect(calculateMeanRate(ramp, DURATION_MS)).toBe(300);
    expect(calculateMeanRate(spike, DURATION_MS)).toBeCloseTo(6500 / 60, 10);
  });

  it("clips a burst that is cut by the end of the workload", () => {
    const partial = calculateExpectedRequests(burst, 25_000);

    // Two full periods (2 * 600) and 5 s of a third: 2 s burst + 3 s base.
    expect(partial).toBe(2 * 600 + 2 * 220 + 3 * 20);
  });

  it("refuses a burst profile that would need an unreasonable number of segments", () => {
    const frantic: WorkloadProfile = { ...burst, burstPeriodMs: 1, burstDurationMs: 1 };

    expect(() => calculateExpectedRequests(frantic, 10_000_000)).toThrow(ExecutionError);
  });
});

describe("poisson arrivals", () => {
  it("is reproducible for the same seed and different for another", () => {
    expect(arrivals(constant(50), 1)).toEqual(arrivals(constant(50), 1));
    expect(arrivals(constant(50), 1)).not.toEqual(arrivals(constant(50), 2));
  });

  it("produces sorted times inside the workload", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100_000 }), (seed) => {
        const times = arrivals(spike, seed);

        expect(
          times.every(
            (time, index) =>
              time >= 0 && time < DURATION_MS && (index === 0 || time >= (times[index - 1] ?? 0)),
          ),
        ).toBe(true);
      }),
      { numRuns: 25 },
    );
  });

  it.each([
    ["constant", constant(100)],
    ["ramp", ramp],
    ["spike", spike],
    ["burst", burst],
  ] as const)(
    "matches the expected count of a %s profile, with Poisson variance",
    (_name, profile) => {
      const expected = calculateExpectedRequests(profile, DURATION_MS);
      const counts = Array.from(
        { length: 200 },
        (_unused, seed) => arrivals(profile, seed + 1).length,
      );
      const mean = counts.reduce((sum, count) => sum + count, 0) / counts.length;
      const variance =
        counts.reduce((sum, count) => sum + (count - mean) ** 2, 0) / (counts.length - 1);

      // The standard error of the mean is sqrt(expected / 200): the tolerance is 5 standard errors.
      expect(Math.abs(mean - expected)).toBeLessThan(5 * Math.sqrt(expected / counts.length));
      // For a Poisson count the variance equals the mean; allow generous sampling error.
      expect(variance / expected).toBeGreaterThan(0.7);
      expect(variance / expected).toBeLessThan(1.4);
    },
  );

  it("has exponential gaps between arrivals at a constant rate", () => {
    const times = generateArrivalTimes({
      profile: constant(1000),
      durationMs: 100_000,
      model: "poisson",
      stream: new RandomStream(99, "gaps"),
    });
    const gaps = times.slice(1).map((time, index) => time - (times[index] ?? 0));
    const meanGap = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
    const varianceGap = gaps.reduce((sum, gap) => sum + (gap - meanGap) ** 2, 0) / gaps.length;

    expect(meanGap).toBeCloseTo(1, 1);
    // For an exponential distribution the standard deviation equals the mean.
    expect(Math.sqrt(varianceGap) / meanGap).toBeCloseTo(1, 1);
  });

  it("concentrates arrivals in the spike", () => {
    const times = arrivals(spike, 5);
    const inSpike = times.filter((time) => time >= 20_000 && time < 30_000).length;

    expect(inSpike).toBeGreaterThan(3500);
    expect(inSpike).toBeLessThan(4500);
  });

  it("produces nothing for a zero rate", () => {
    expect(arrivals(constant(0), 1)).toEqual([]);
  });

  it("stops when the arrival budget is exceeded", () => {
    expect(() =>
      generateArrivalTimes({
        profile: constant(1000),
        durationMs: DURATION_MS,
        model: "poisson",
        stream: new RandomStream(1, "budget"),
        maxArrivals: 100,
      }),
    ).toThrow(ExecutionError);
  });
});

describe("deterministic arrivals", () => {
  it("spaces arrivals evenly at a constant rate", () => {
    const times = generateArrivalTimes({
      profile: constant(10),
      durationMs: 1000,
      model: "deterministic",
      stream: new RandomStream(1, "unused"),
    });

    expect(times).toHaveLength(10);
    expect(times[0]).toBeCloseTo(100, 6);
    times.slice(1).forEach((time, index) => {
      expect(time - (times[index] ?? 0)).toBeCloseTo(100, 6);
    });
  });

  it("produces the whole number of expected requests, without drawing random numbers", () => {
    const stream = new RandomStream(1, "untouched");
    const reference = new RandomStream(1, "untouched").nextFloat();

    const times = generateArrivalTimes({
      profile: ramp,
      durationMs: DURATION_MS,
      model: "deterministic",
      stream,
    });

    expect(times).toHaveLength(Math.floor(calculateExpectedRequests(ramp, DURATION_MS)));
    expect(stream.nextFloat()).toBe(reference);
  });

  it("follows a changing rate: gaps shrink while a ramp climbs", () => {
    const times = arrivals(ramp, 1, "deterministic");
    const firstGap = (times[1] ?? 0) - (times[0] ?? 0);
    const lastGap = (times.at(-1) ?? 0) - (times.at(-2) ?? 0);

    expect(lastGap).toBeLessThan(firstGap / 3);
  });

  it("places the right number of arrivals in a spike", () => {
    const times = arrivals(spike, 1, "deterministic");

    expect(times.filter((time) => time >= 20_000 && time < 30_000).length).toBeGreaterThanOrEqual(
      3999,
    );
    expect(times.filter((time) => time >= 20_000 && time < 30_000).length).toBeLessThanOrEqual(
      4001,
    );
  });

  it("stops when the arrival budget is exceeded", () => {
    expect(() =>
      generateArrivalTimes({
        profile: constant(1000),
        durationMs: DURATION_MS,
        model: "deterministic",
        stream: new RandomStream(1, "budget"),
        maxArrivals: 10,
      }),
    ).toThrow(ExecutionError);
  });
});
