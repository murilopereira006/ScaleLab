import { ExecutionError, RandomStream } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import {
  assertValidServiceTimeDistribution,
  sampleServiceTime,
  type ServiceTimeDistribution,
} from "./service-time";

function summarize(distribution: ServiceTimeDistribution, meanMs: number, count: number) {
  const stream = new RandomStream(7, "service");
  let sum = 0;
  let sumSquares = 0;
  for (let index = 0; index < count; index += 1) {
    const value = sampleServiceTime(distribution, meanMs, stream);
    sum += value;
    sumSquares += value * value;
  }
  const mean = sum / count;
  return { mean, deviation: Math.sqrt(sumSquares / count - mean * mean) };
}

describe("sampleServiceTime", () => {
  it("is exactly the mean when constant", () => {
    const stream = new RandomStream(1, "s");

    expect(sampleServiceTime({ kind: "constant" }, 12.5, stream)).toBe(12.5);
  });

  it("has the declared mean and a deviation equal to it when exponential", () => {
    const { mean, deviation } = summarize({ kind: "exponential" }, 20, 200_000);

    // Standard error of the mean is 20 / sqrt(200000) ≈ 0.045, so 0.3 is more than six of them.
    expect(mean).toBeCloseTo(20, 0);
    expect(Math.abs(mean - 20)).toBeLessThan(0.3);
    expect(Math.abs(deviation - 20)).toBeLessThan(0.5);
  });

  it("has the declared mean and coefficient of variation when lognormal", () => {
    const { mean, deviation } = summarize(
      { kind: "lognormal", coefficientOfVariation: 0.5 },
      10,
      200_000,
    );

    expect(Math.abs(mean - 10)).toBeLessThan(0.1);
    expect(Math.abs(deviation / mean - 0.5)).toBeLessThan(0.02);
  });

  it("never returns a negative time", () => {
    const stream = new RandomStream(3, "s");
    for (const distribution of [
      { kind: "exponential" },
      { kind: "lognormal", coefficientOfVariation: 2 },
    ] as const) {
      for (let index = 0; index < 10_000; index += 1) {
        expect(sampleServiceTime(distribution, 5, stream)).toBeGreaterThan(0);
      }
    }
  });

  it("is zero for a free step without drawing from the stream", () => {
    const used = new RandomStream(9, "s");
    const untouched = new RandomStream(9, "s");

    expect(sampleServiceTime({ kind: "exponential" }, 0, used)).toBe(0);
    expect(used.nextUint32()).toBe(untouched.nextUint32());
  });

  it("repeats the same sequence for the same stream", () => {
    const first = new RandomStream(5, "a");
    const second = new RandomStream(5, "a");
    const distribution = { kind: "lognormal", coefficientOfVariation: 1 } as const;

    for (let index = 0; index < 100; index += 1) {
      expect(sampleServiceTime(distribution, 3, first)).toBe(
        sampleServiceTime(distribution, 3, second),
      );
    }
  });
});

describe("assertValidServiceTimeDistribution", () => {
  it("rejects a lognormal without a usable coefficient of variation", () => {
    for (const coefficientOfVariation of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => {
        assertValidServiceTimeDistribution({ kind: "lognormal", coefficientOfVariation });
      }).toThrow(ExecutionError);
    }
    expect(() => {
      assertValidServiceTimeDistribution({ kind: "lognormal", coefficientOfVariation: 1 });
      assertValidServiceTimeDistribution({ kind: "constant" });
    }).not.toThrow();
  });
});
