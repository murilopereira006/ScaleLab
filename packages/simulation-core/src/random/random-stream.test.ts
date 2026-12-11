import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { RandomStream, RandomStreams } from "./random-stream";

function sample(stream: RandomStream, count: number): number[] {
  return Array.from({ length: count }, () => stream.nextFloat());
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function variance(values: readonly number[]): number {
  const average = mean(values);
  return mean(values.map((value) => (value - average) ** 2));
}

describe("determinism", () => {
  it("gives the same sequence for the same seed and name", () => {
    const first = sample(new RandomStream(42, "arrivals"), 100);
    const second = sample(new RandomStream(42, "arrivals"), 100);

    expect(first).toEqual(second);
  });

  it("gives different sequences for different names or seeds", () => {
    const base = sample(new RandomStream(42, "arrivals"), 20);

    expect(sample(new RandomStream(42, "service"), 20)).not.toEqual(base);
    expect(sample(new RandomStream(43, "arrivals"), 20)).not.toEqual(base);
  });

  it("does not depend on the order in which streams are created", () => {
    const streamsA = new RandomStreams(7);
    const firstA = sample(streamsA.stream("a"), 10);
    sample(streamsA.stream("b"), 10);

    const streamsB = new RandomStreams(7);
    sample(streamsB.stream("b"), 10);
    sample(streamsB.stream("c"), 10);
    const firstB = sample(streamsB.stream("a"), 10);

    expect(firstA).toEqual(firstB);
  });

  it("continues the sequence when a stream is asked for again", () => {
    const streams = new RandomStreams(1);
    const first = streams.stream("x").nextFloat();
    const second = streams.stream("x").nextFloat();

    expect(second).not.toBe(first);
    expect(streams.stream("x")).toBe(streams.stream("x"));
  });

  it("rejects seeds that are not unsigned 32-bit integers", () => {
    expect(() => new RandomStreams(-1)).toThrow(RangeError);
    expect(() => new RandomStreams(1.5)).toThrow(RangeError);
    expect(() => new RandomStreams(2 ** 32)).toThrow(RangeError);
    expect(() => new RandomStreams(2 ** 32 - 1)).not.toThrow();
  });

  it("always yields values in [0, 1) for any seed and name", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 32 - 1 }), fc.string(), (seed, name) => {
        const stream = new RandomStream(seed, name);
        for (let index = 0; index < 50; index += 1) {
          const value = stream.nextFloat();
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThan(1);
        }
      }),
    );
  });
});

describe("statistical quality", () => {
  it.each([1, 2, 3, 4, 5])("is uniform for seed %s (chi-square on 10 buckets)", (seed) => {
    const stream = new RandomStream(seed, "uniformity");
    const samples = 100_000;
    const buckets = new Array<number>(10).fill(0);
    for (let index = 0; index < samples; index += 1) {
      const bucket = Math.floor(stream.nextFloat() * 10);
      buckets[bucket] = (buckets[bucket] ?? 0) + 1;
    }

    const expected = samples / 10;
    const chiSquare = buckets.reduce((sum, count) => sum + (count - expected) ** 2 / expected, 0);

    // 9 degrees of freedom: 33.7 is the critical value at the 0.0001 level.
    expect(chiSquare).toBeLessThan(33.7);
  });

  it("has the mean and variance of a uniform distribution", () => {
    const values = sample(new RandomStream(9, "moments"), 200_000);

    expect(mean(values)).toBeCloseTo(0.5, 2);
    expect(variance(values)).toBeCloseTo(1 / 12, 2);
  });

  it("produces uncorrelated streams for different names", () => {
    const first = sample(new RandomStream(11, "one"), 50_000);
    const second = sample(new RandomStream(11, "two"), 50_000);
    const meanFirst = mean(first);
    const meanSecond = mean(second);
    const covariance = mean(
      first.map((value, index) => (value - meanFirst) * ((second[index] ?? 0) - meanSecond)),
    );
    const correlation = covariance / Math.sqrt(variance(first) * variance(second));

    expect(Math.abs(correlation)).toBeLessThan(0.02);
  });

  it("produces uncorrelated consecutive values", () => {
    const values = sample(new RandomStream(13, "serial"), 50_001);
    const shifted = values.slice(1);
    const base = values.slice(0, -1);
    const meanBase = mean(base);
    const meanShifted = mean(shifted);
    const covariance = mean(
      base.map((value, index) => (value - meanBase) * ((shifted[index] ?? 0) - meanShifted)),
    );

    expect(Math.abs(covariance / variance(base))).toBeLessThan(0.02);
  });
});

describe("distributions", () => {
  it("draws exponential numbers with mean 1 / rate", () => {
    const stream = new RandomStream(3, "exp");
    const values = Array.from({ length: 200_000 }, () => stream.nextExponential(4));

    expect(mean(values)).toBeCloseTo(0.25, 2);
    expect(variance(values)).toBeCloseTo(1 / 16, 2);
    expect(values.every((value) => value >= 0)).toBe(true);
  });

  it("rejects an exponential rate that is not positive and finite", () => {
    const stream = new RandomStream(3, "exp");

    expect(() => stream.nextExponential(0)).toThrow(RangeError);
    expect(() => stream.nextExponential(Number.NaN)).toThrow(RangeError);
    expect(() => stream.nextExponential(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("draws standard normal numbers", () => {
    const stream = new RandomStream(5, "normal");
    const values = Array.from({ length: 200_000 }, () => stream.nextNormal());

    expect(mean(values)).toBeCloseTo(0, 1);
    expect(variance(values)).toBeCloseTo(1, 1);
  });

  it("draws integers within range and covers every value", () => {
    const stream = new RandomStream(8, "ints");
    const seen = new Set<number>();
    for (let index = 0; index < 1000; index += 1) {
      const value = stream.nextInt(6);
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(6);
      seen.add(value);
    }

    expect(seen.size).toBe(6);
  });

  it("rejects an invalid integer bound", () => {
    const stream = new RandomStream(8, "ints");

    expect(() => stream.nextInt(0)).toThrow(RangeError);
    expect(() => stream.nextInt(1.5)).toThrow(RangeError);
  });
});
