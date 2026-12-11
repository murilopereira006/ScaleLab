import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DEFAULT_LATENCY_BOUNDS_MS, FixedBucketHistogram } from "./latency-histogram";

describe("FixedBucketHistogram", () => {
  it("counts a latency in the first bucket whose bound is not below it", () => {
    const histogram = new FixedBucketHistogram([10, 100]);
    for (const value of [0, 10, 10.5, 100, 100.1, 5000]) {
      histogram.record(value);
    }

    expect(histogram.data().counts).toEqual([2, 2, 2]);
    expect(histogram.count).toBe(6);
  });

  it("keeps the count, sum, minimum and maximum exact", () => {
    const histogram = new FixedBucketHistogram();
    for (const value of [3, 7, 120]) {
      histogram.record(value);
    }

    expect(histogram.data()).toMatchObject({ count: 3, sumMs: 130, minMs: 3, maxMs: 120 });
    expect(new FixedBucketHistogram().data()).toMatchObject({ count: 0, minMs: 0, maxMs: 0 });
  });

  it("always puts every latency in exactly one bucket", () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0, max: 1e6, noNaN: true }), { maxLength: 200 }),
        (values) => {
          const histogram = new FixedBucketHistogram();
          values.forEach((value) => {
            histogram.record(value);
          });

          expect(histogram.data().counts.reduce((sum, count) => sum + count, 0)).toBe(
            values.length,
          );
          expect(histogram.data().counts).toHaveLength(DEFAULT_LATENCY_BOUNDS_MS.length + 1);
        },
      ),
    );
  });

  it("adds histograms with the same bounds, and refuses others", () => {
    const a = new FixedBucketHistogram();
    const b = new FixedBucketHistogram();
    a.record(5);
    b.record(50);
    b.record(70);

    a.merge(b.data());

    expect(a.data()).toMatchObject({ count: 3, sumMs: 125, minMs: 5, maxMs: 70 });
    expect(() => {
      a.merge(new FixedBucketHistogram([1, 2]).data());
    }).toThrow(RangeError);
  });

  it("refuses bounds that are not increasing, and values that are not latencies", () => {
    for (const bounds of [[], [5, 5], [10, 1], [0, 1], [1, Number.POSITIVE_INFINITY]]) {
      expect(() => new FixedBucketHistogram(bounds)).toThrow(RangeError);
    }
    expect(() => {
      new FixedBucketHistogram().record(-1);
    }).toThrow(RangeError);
  });
});
