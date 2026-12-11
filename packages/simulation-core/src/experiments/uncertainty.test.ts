import { describe, expect, it } from "vitest";
import { RandomStream } from "../random";
import {
  calculateConfidenceInterval,
  estimateRunsNeeded,
  studentTCdf,
  studentTQuantile,
} from "./uncertainty";

describe("Student t distribution", () => {
  it.each([
    [1, 12.7062],
    [2, 4.3027],
    [5, 2.5706],
    [10, 2.2281],
    [30, 2.0423],
    [1000, 1.9623],
  ])("has the textbook 97.5%% quantile for %d degrees of freedom", (degrees, expected) => {
    expect(studentTQuantile(0.975, degrees)).toBeCloseTo(expected, 3);
  });

  it("is symmetric, and the quantile undoes the distribution function", () => {
    expect(studentTQuantile(0.025, 7)).toBeCloseTo(-studentTQuantile(0.975, 7), 9);
    expect(studentTCdf(0, 4)).toBeCloseTo(0.5, 12);
    for (const probability of [0.6, 0.9, 0.99]) {
      expect(studentTCdf(studentTQuantile(probability, 8), 8)).toBeCloseTo(probability, 9);
    }
  });

  it("refuses a probability outside (0, 1)", () => {
    expect(() => studentTQuantile(1, 5)).toThrow(RangeError);
    expect(() => studentTQuantile(0.5, 0)).toThrow(RangeError);
  });
});

describe("calculateConfidenceInterval", () => {
  it("is centered on the mean and as wide as t times the standard error", () => {
    const interval = calculateConfidenceInterval([10, 12, 11, 13, 9, 10, 12, 11]);

    expect(interval.mean).toBeCloseTo(11, 12);
    expect((interval.lower + interval.upper) / 2).toBeCloseTo(11, 12);
    expect(interval.halfWidth).toBeCloseTo(studentTQuantile(0.975, 7) * interval.standardError, 12);
    expect(interval.count).toBe(8);
  });

  it("widens with the confidence and narrows with more runs", () => {
    const values = Array.from({ length: 40 }, (_, index) => 100 + ((index * 37) % 11));

    expect(calculateConfidenceInterval(values, 0.99).halfWidth).toBeGreaterThan(
      calculateConfidenceInterval(values, 0.9).halfWidth,
    );
    expect(calculateConfidenceInterval(values).halfWidth).toBeLessThan(
      calculateConfidenceInterval(values.slice(0, 10)).halfWidth,
    );
  });

  it("covers the real mean as often as the level says", () => {
    // Samples of 10 normal numbers with mean 5: the 95% interval should hold 5 in about 95% of them.
    let covered = 0;
    const trials = 3000;
    for (let trial = 0; trial < trials; trial += 1) {
      const stream = new RandomStream(trial, "coverage");
      const sample = Array.from({ length: 10 }, () => 5 + 2 * stream.nextNormal());
      const interval = calculateConfidenceInterval(sample);
      if (interval.lower <= 5 && 5 <= interval.upper) {
        covered += 1;
      }
    }

    // The standard error of a proportion near 0.95 over 3,000 trials is about 0.004.
    expect(Math.abs(covered / trials - 0.95)).toBeLessThan(0.02);
  });

  it("needs two runs and a level between 0 and 1", () => {
    expect(() => calculateConfidenceInterval([1])).toThrow(RangeError);
    expect(() => calculateConfidenceInterval([1, 2], 1)).toThrow(RangeError);
  });

  it("reports the relative precision, infinite when the mean is zero", () => {
    expect(calculateConfidenceInterval([9, 11]).relativeHalfWidth).toBeGreaterThan(0);
    expect(calculateConfidenceInterval([-1, 1]).relativeHalfWidth).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("estimateRunsNeeded", () => {
  it("asks for more runs the tighter the interval has to be", () => {
    const pilot = [10, 14, 9, 12, 11, 13];

    expect(estimateRunsNeeded(pilot, 0.5)).toBeGreaterThan(estimateRunsNeeded(pilot, 2));
    expect(() => estimateRunsNeeded(pilot, 0)).toThrow(RangeError);
  });
});
