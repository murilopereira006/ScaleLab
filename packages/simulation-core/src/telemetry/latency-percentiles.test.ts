import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { RandomStream } from "../random";
import { FixedBucketHistogram } from "./latency-histogram";
import { calculateLatencyPercentile, calculateLatencyPercentiles } from "./latency-percentiles";

const histogramOf = (values: readonly number[]) => {
  const histogram = new FixedBucketHistogram();
  values.forEach((value) => {
    histogram.record(value);
  });
  return histogram.data();
};

describe("calculateLatencyPercentile", () => {
  it("is zero for no latencies", () => {
    expect(calculateLatencyPercentile(histogramOf([]), 0.99)).toBe(0);
  });

  it("is the value itself when there is only one latency", () => {
    expect(calculateLatencyPercentile(histogramOf([37]), 0.5)).toBe(37);
    expect(calculateLatencyPercentile(histogramOf([37]), 0.99)).toBe(37);
  });

  it("interpolates inside the bucket", () => {
    // Four latencies in the bucket 10 to 20 ms (the first and last are known exactly).
    const data = histogramOf([11, 12, 14, 18]);

    expect(calculateLatencyPercentile(data, 0)).toBeGreaterThanOrEqual(11);
    expect(calculateLatencyPercentile(data, 1)).toBeLessThanOrEqual(18);
    expect(calculateLatencyPercentile(data, 0.5)).toBeGreaterThan(11);
    expect(calculateLatencyPercentile(data, 0.5)).toBeLessThan(18);
  });

  it("gives p50, p95 and p99 in order", () => {
    const stream = new RandomStream(4, "p");
    const data = histogramOf(Array.from({ length: 5000 }, () => stream.nextExponential(1 / 40)));
    const { p50Ms, p95Ms, p99Ms } = calculateLatencyPercentiles(data);

    expect(p50Ms).toBeLessThan(p95Ms);
    expect(p95Ms).toBeLessThan(p99Ms);
    // Exponential with mean 40 ms: the median is 40 ln 2 = 27.7 ms and the p95 is 40 ln 20 = 119.8 ms.
    expect(Math.abs(p50Ms - 27.7)).toBeLessThan(0.35 * 27.7);
    expect(Math.abs(p95Ms - 119.8)).toBeLessThan(0.35 * 119.8);
  });

  it("is inside the bucket of the exact value, whatever the latencies", () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0.01, max: 50_000, noNaN: true }), {
          minLength: 1,
          maxLength: 300,
        }),
        fc.double({ min: 0.01, max: 0.999, noNaN: true }),
        (values, quantile) => {
          const data = histogramOf(values);
          const sorted = [...values].sort((a, b) => a - b);
          const exact =
            sorted[Math.min(sorted.length - 1, Math.ceil(quantile * sorted.length) - 1)] ?? 0;
          const index = data.boundsMs.findIndex((bound) => exact <= bound);
          const lower = index <= 0 ? 0 : (data.boundsMs[index - 1] ?? 0);
          const upper = index < 0 ? data.maxMs : (data.boundsMs[index] ?? data.maxMs);
          const estimate = calculateLatencyPercentile(data, quantile);

          expect(estimate).toBeGreaterThanOrEqual(Math.min(lower, data.minMs) - 1e-9);
          expect(estimate).toBeLessThanOrEqual(Math.max(upper, data.maxMs) + 1e-9);
          expect(estimate).toBeGreaterThanOrEqual(data.minMs - 1e-9);
          expect(estimate).toBeLessThanOrEqual(data.maxMs + 1e-9);
        },
      ),
    );
  });

  it("refuses a quantile outside 0 to 1", () => {
    expect(() => calculateLatencyPercentile(histogramOf([1]), 1.1)).toThrow(RangeError);
  });
});
