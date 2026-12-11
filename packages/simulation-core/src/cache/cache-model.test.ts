import { describe, expect, it } from "vitest";
import { RandomStream } from "../random";
import {
  buildZipfPopularity,
  calculateCacheHitRatio,
  calculateCacheHitRatioAfter,
  calculateCacheWarmUpSeconds,
  calculateHitRatioAtResidence,
  calculateOccupancyAtResidence,
  type CacheModelInput,
} from "./index";

const baseInput: CacheModelInput = {
  keyspaceSize: 1000,
  zipfExponent: 1,
  itemCapacity: 100,
  ttlSeconds: null,
  lookupRatePerSecond: 500,
};

describe("buildZipfPopularity", () => {
  it("gives probabilities that add up to one", () => {
    const total = buildZipfPopularity(1000, 0.9).reduce(
      (sum, entry) => sum + entry.count * entry.probability,
      0,
    );

    expect(total).toBeCloseTo(1, 12);
  });

  it("makes every key equally likely when the exponent is zero", () => {
    const classes = buildZipfPopularity(500, 0);

    classes.forEach((entry) => {
      expect(entry.probability).toBeCloseTo(1 / 500, 12);
    });
  });

  it("keeps a million keys cheap by grouping the tail, and still adds up to one", () => {
    const classes = buildZipfPopularity(1_000_000, 0.99);

    expect(classes.length).toBeLessThan(6000);
    expect(classes.reduce((sum, entry) => sum + entry.count, 0)).toBe(1_000_000);
    expect(classes.reduce((sum, entry) => sum + entry.count * entry.probability, 0)).toBeCloseTo(
      1,
      9,
    );
  });

  it("is close to the exact model when the tail is grouped", () => {
    const exact = buildZipfPopularity(30_000, 1.1, 30_000);
    const grouped = buildZipfPopularity(30_000, 1.1, 500);
    const input: CacheModelInput = {
      ...baseInput,
      keyspaceSize: 30_000,
      zipfExponent: 1.1,
      itemCapacity: 3000,
      lookupRatePerSecond: 2000,
    };

    const exactHit = calculateCacheHitRatio(input, exact).hitRatio;
    const groupedHit = calculateCacheHitRatio(input, grouped).hitRatio;

    expect(Math.abs(exactHit - groupedHit)).toBeLessThan(0.002);
  });

  it("rejects invalid parameters", () => {
    expect(() => buildZipfPopularity(0, 1)).toThrow(RangeError);
    expect(() => buildZipfPopularity(10, -1)).toThrow(RangeError);
  });
});

describe("calculateCacheHitRatio", () => {
  it("equals capacity over keyspace for uniform popularity (the exact LRU result)", () => {
    const result = calculateCacheHitRatio({ ...baseInput, zipfExponent: 0, itemCapacity: 250 });

    expect(result.hitRatio).toBeCloseTo(0.25, 6);
    expect(result.occupancyItems).toBeCloseTo(250, 4);
  });

  it("hits every lookup once the whole keyspace fits and nothing expires", () => {
    const result = calculateCacheHitRatio({ ...baseInput, itemCapacity: 1000 });

    expect(result.hitRatio).toBe(1);
    expect(result.holdsWholeKeyspace).toBe(true);
    expect(result.residenceTimeSeconds).toBe(Number.POSITIVE_INFINITY);
  });

  it("is limited by the TTL even when everything fits", () => {
    const input: CacheModelInput = { ...baseInput, itemCapacity: 1000, ttlSeconds: 2 };
    const classes = buildZipfPopularity(1000, 1);
    const expected = classes.reduce(
      (sum, entry) =>
        sum + entry.count * entry.probability * (1 - Math.exp(-500 * entry.probability * 2)),
      0,
    );

    const result = calculateCacheHitRatio(input);

    expect(result.hitRatio).toBeCloseTo(expected, 10);
    expect(result.hitRatio).toBeLessThan(1);
    expect(result.holdsWholeKeyspace).toBe(false);
  });

  it("never hits without memory or without traffic", () => {
    expect(calculateCacheHitRatio({ ...baseInput, itemCapacity: 0 }).hitRatio).toBe(0);
    expect(calculateCacheHitRatio({ ...baseInput, lookupRatePerSecond: 0 }).hitRatio).toBe(0);
  });

  it("improves with more memory", () => {
    const ratios = [10, 50, 100, 300, 800].map(
      (itemCapacity) => calculateCacheHitRatio({ ...baseInput, itemCapacity }).hitRatio,
    );

    expect(ratios).toEqual([...ratios].sort((a, b) => a - b));
    expect(ratios[0]).toBeGreaterThan(0);
  });

  it("improves with more skewed popularity", () => {
    const ratios = [0, 0.5, 1, 1.5].map(
      (zipfExponent) => calculateCacheHitRatio({ ...baseInput, zipfExponent }).hitRatio,
    );

    expect(ratios).toEqual([...ratios].sort((a, b) => a - b));
  });

  it("does not depend on the lookup rate when only capacity limits the cache", () => {
    const slow = calculateCacheHitRatio({ ...baseInput, lookupRatePerSecond: 10 }).hitRatio;
    const fast = calculateCacheHitRatio({ ...baseInput, lookupRatePerSecond: 10_000 }).hitRatio;

    expect(fast).toBeCloseTo(slow, 6);
  });

  it("improves with the lookup rate when a TTL limits the cache", () => {
    const withTtl = { ...baseInput, itemCapacity: 1000, ttlSeconds: 1 };

    expect(
      calculateCacheHitRatio({ ...withTtl, lookupRatePerSecond: 5000 }).hitRatio,
    ).toBeGreaterThan(calculateCacheHitRatio({ ...withTtl, lookupRatePerSecond: 50 }).hitRatio);
  });
});

/** Draws keys with Zipf popularity by inverting the cumulative distribution. */
function createZipfSampler(
  keyspaceSize: number,
  exponent: number,
  stream: RandomStream,
): () => number {
  const cumulative: number[] = [];
  let total = 0;
  for (let rank = 1; rank <= keyspaceSize; rank += 1) {
    total += rank ** -exponent;
    cumulative.push(total);
  }
  return () => {
    const target = stream.nextFloat() * total;
    let low = 0;
    let high = keyspaceSize - 1;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if ((cumulative[middle] ?? 0) < target) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    return low;
  };
}

describe("agreement with a simulated cache", () => {
  it.each([
    [1000, 1, 100],
    [2000, 0.8, 300],
    [500, 1.2, 25],
  ])(
    "predicts the hit ratio of an LRU cache (N=%s, alpha=%s, capacity=%s)",
    (keyspace, exponent, capacity) => {
      const next = createZipfSampler(keyspace, exponent, new RandomStream(2026, "lru"));
      const cache = new Map<number, true>();
      let hits = 0;
      const warmUp = 50_000;
      const measured = 300_000;
      for (let request = 0; request < warmUp + measured; request += 1) {
        const key = next();
        const isHit = cache.delete(key);
        cache.set(key, true);
        if (cache.size > capacity) {
          const oldest = cache.keys().next().value;
          if (oldest !== undefined) {
            cache.delete(oldest);
          }
        }
        if (request >= warmUp && isHit) {
          hits += 1;
        }
      }

      const predicted = calculateCacheHitRatio({
        keyspaceSize: keyspace,
        zipfExponent: exponent,
        itemCapacity: capacity,
        ttlSeconds: null,
        lookupRatePerSecond: 1000,
      }).hitRatio;

      expect(Math.abs(predicted - hits / measured)).toBeLessThan(0.02);
    },
  );

  it("predicts the hit ratio of a cache whose items expire after an idle period", () => {
    const rate = 200;
    const ttlSeconds = 1.5;
    const stream = new RandomStream(7, "ttl-keys");
    const clock = new RandomStream(7, "ttl-clock");
    const next = createZipfSampler(1000, 1, stream);
    const lastAccess = new Map<number, number>();
    let now = 0;
    let hits = 0;
    const warmUp = 20_000;
    const measured = 200_000;
    for (let request = 0; request < warmUp + measured; request += 1) {
      now += clock.nextExponential(rate);
      const key = next();
      const previous = lastAccess.get(key);
      const isHit = previous !== undefined && now - previous <= ttlSeconds;
      lastAccess.set(key, now);
      if (request >= warmUp && isHit) {
        hits += 1;
      }
    }

    const predicted = calculateCacheHitRatio({
      keyspaceSize: 1000,
      zipfExponent: 1,
      itemCapacity: 1000,
      ttlSeconds,
      lookupRatePerSecond: rate,
    }).hitRatio;

    expect(Math.abs(predicted - hits / measured)).toBeLessThan(0.02);
  });
});

describe("warm-up", () => {
  it("starts with no hits and rises to the steady-state hit ratio", () => {
    const steady = calculateCacheHitRatio(baseInput).hitRatio;
    const curve = [0, 0.1, 0.5, 2, 10, 60].map((seconds) =>
      calculateCacheHitRatioAfter(baseInput, seconds),
    );

    expect(curve[0]).toBe(0);
    expect(curve).toEqual([...curve].sort((a, b) => a - b));
    expect(curve.at(-1) ?? 0).toBeCloseTo(steady, 3);
  });

  it("never exceeds the steady-state hit ratio", () => {
    const steady = calculateCacheHitRatio(baseInput).hitRatio;

    [0.01, 1, 10, 1000].forEach((seconds) => {
      expect(calculateCacheHitRatioAfter(baseInput, seconds)).toBeLessThanOrEqual(steady + 1e-12);
    });
  });

  it("is shorter for a busier cache", () => {
    const slow = calculateCacheWarmUpSeconds({ ...baseInput, lookupRatePerSecond: 50 });
    const fast = calculateCacheWarmUpSeconds({ ...baseInput, lookupRatePerSecond: 5000 });

    expect(fast).toBeLessThan(slow);
    expect(fast).toBeCloseTo(slow / 100, 1);
  });

  it("reaches the requested fraction of the steady-state hit ratio at the time it reports", () => {
    const seconds = calculateCacheWarmUpSeconds(baseInput, 0.9);
    const steady = calculateCacheHitRatio(baseInput).hitRatio;

    expect(calculateCacheHitRatioAfter(baseInput, seconds)).toBeGreaterThanOrEqual(
      steady * 0.9 - 1e-9,
    );
    expect(calculateCacheHitRatioAfter(baseInput, seconds * 0.95)).toBeLessThan(steady * 0.9);
  });

  it("needs no warm-up when nothing can be cached", () => {
    expect(calculateCacheWarmUpSeconds({ ...baseInput, itemCapacity: 0 })).toBe(0);
  });
});

describe("calculateHitRatioAtResidence", () => {
  it("gives the steady-state hit ratio at the steady-state residence time", () => {
    const steady = calculateCacheHitRatio(baseInput);
    const classes = buildZipfPopularity(baseInput.keyspaceSize, baseInput.zipfExponent);

    expect(
      calculateHitRatioAtResidence(
        classes,
        baseInput.lookupRatePerSecond,
        steady.residenceTimeSeconds,
      ),
    ).toBeCloseTo(steady.hitRatio, 12);
  });

  it("is zero without residence time and grows with it", () => {
    const classes = buildZipfPopularity(baseInput.keyspaceSize, baseInput.zipfExponent);
    const at = (seconds: number) => calculateHitRatioAtResidence(classes, 500, seconds);

    expect(at(0)).toBe(0);
    expect(at(0.1)).toBeLessThan(at(1));
    expect(at(1)).toBeLessThan(at(10));
  });
});

describe("calculateOccupancyAtResidence", () => {
  it("fills the cache to its capacity at the steady-state residence time", () => {
    const steady = calculateCacheHitRatio(baseInput);
    const classes = buildZipfPopularity(baseInput.keyspaceSize, baseInput.zipfExponent);

    expect(
      calculateOccupancyAtResidence(
        classes,
        baseInput.lookupRatePerSecond,
        steady.residenceTimeSeconds,
      ),
    ).toBeCloseTo(baseInput.itemCapacity, 6);
    expect(calculateOccupancyAtResidence(classes, 500, 0)).toBe(0);
  });
});
