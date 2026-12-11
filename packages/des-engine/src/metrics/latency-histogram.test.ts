import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { LatencyHistogram } from "./latency-histogram";

describe("LatencyHistogram", () => {
  it("is all zeros when empty", () => {
    const histogram = new LatencyHistogram();

    expect(histogram.count).toBe(0);
    expect(histogram.mean()).toBe(0);
    expect(histogram.min).toBe(0);
    expect(histogram.percentile(0.99)).toBe(0);
  });

  it("keeps the count, mean, minimum and maximum exact", () => {
    const histogram = new LatencyHistogram();
    for (const value of [10, 20, 30, 40]) {
      histogram.record(value);
    }

    expect(histogram.count).toBe(4);
    expect(histogram.mean()).toBe(25);
    expect(histogram.min).toBe(10);
    expect(histogram.max).toBe(40);
  });

  it("counts zero latencies", () => {
    const histogram = new LatencyHistogram();
    histogram.record(0);
    histogram.record(0);
    histogram.record(5);

    expect(histogram.percentile(0.5)).toBe(0);
    expect(histogram.percentile(1)).toBeCloseTo(5, 1);
  });

  it("rejects a latency that is negative or not finite", () => {
    const histogram = new LatencyHistogram();

    expect(() => {
      histogram.record(-1);
    }).toThrow(RangeError);
    expect(() => {
      histogram.record(Number.NaN);
    }).toThrow(RangeError);
  });

  it("gives percentiles within 1% of the exact ones", () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0.001, max: 1e6, noNaN: true }), {
          minLength: 1,
          maxLength: 300,
        }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (values, quantile) => {
          const histogram = new LatencyHistogram();
          for (const value of values) {
            histogram.record(value);
          }
          const sorted = [...values].sort((a, b) => a - b);
          const exact =
            sorted[
              Math.min(sorted.length - 1, Math.max(0, Math.ceil(quantile * sorted.length) - 1))
            ] ?? 0;

          expect(Math.abs(histogram.percentile(quantile) - exact)).toBeLessThanOrEqual(
            exact * 0.0101,
          );
        },
      ),
    );
  });
});
