import { calculateCacheHitRatio } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { cacheAsideInput, type CacheAsideOptions } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";

function run(options: CacheAsideOptions, cacheStart: "cold" | "warm") {
  const result = runDiscreteEventSimulation(cacheAsideInput({ ratePerSecond: 500, ...options }), {
    cacheStart,
  });
  const cache = result.nodes.find((node) => node.nodeId === "cache");
  if (cache === undefined) {
    throw new Error("No cache.");
  }
  return { cache, misses: cache.cacheLookups - cache.cacheHits };
}

describe("cache capacity, eviction and expiration", () => {
  it("evicts once the cache is full, and never expires without a TTL", () => {
    const { cache, misses } = run({ itemCapacity: 100, durationMs: 60_000 }, "warm");

    expect(cache.cacheExpirations).toBe(0);
    expect(cache.cacheEvictions).toBe(misses);
    expect(cache.cacheOccupancyItems).toBeCloseTo(100, 0);
    expect(cache.cacheCapacityItems).toBe(100);
  });

  it("does not evict while the cache has room: the misses are first requests", () => {
    // Room for the whole keyspace: after the first requests of each key, nothing is missed.
    const { cache, misses } = run({ itemCapacity: 1000, durationMs: 60_000 }, "cold");

    expect(cache.cacheEvictions).toBe(0);
    expect(cache.cacheOccupancyItems).toBeLessThanOrEqual(1000);
    expect(misses).toBeGreaterThan(0);
    expect(cache.cacheHits / cache.cacheLookups).toBeGreaterThan(0.9);
  });

  it("expires items instead of evicting them when the TTL is what limits the cache", () => {
    // Keys are asked for rarely and live only 200 ms: the cache never fills.
    const { cache } = run(
      {
        keyspaceSize: 5000,
        itemCapacity: 5000,
        ttlMs: 200,
        ratePerSecond: 100,
        durationMs: 60_000,
      },
      "warm",
    );

    expect(cache.cacheExpirations).toBeGreaterThan(0);
    expect(cache.cacheEvictions).toBe(0);
    expect(cache.cacheOccupancyItems).toBeLessThan(cache.cacheCapacityItems);
  });

  it("splits the misses between expirations and evictions as the Che model does", () => {
    const options = {
      keyspaceSize: 1000,
      itemCapacity: 100,
      ttlMs: 400,
      ratePerSecond: 200,
      durationMs: 120_000,
    };
    const { cache, misses } = run(options, "warm");
    const model = {
      keyspaceSize: 1000,
      zipfExponent: 1,
      itemCapacity: 100,
      lookupRatePerSecond: 200,
    };
    const withTtl = calculateCacheHitRatio({ ...model, ttlSeconds: 0.4 }).hitRatio;
    const byCapacity = calculateCacheHitRatio({ ...model, ttlSeconds: null }).hitRatio;

    // The hits lost to the TTL, over all the misses.
    const expectedShare = (byCapacity - withTtl) / (1 - withTtl);
    expect(withTtl).toBeLessThan(byCapacity);
    expect(Math.abs(cache.cacheExpirations / misses - expectedShare)).toBeLessThan(0.02);
    // The TTL keeps the cache from filling, so the rest of the misses are first requests.
    expect(cache.cacheEvictions).toBe(0);
    expect(cache.cacheExpirations).toBeLessThan(misses);
  });

  it("fills a cold cache before it evicts anything", () => {
    const short = run({ itemCapacity: 100, ratePerSecond: 100, durationMs: 1000 }, "cold");
    const long = run({ itemCapacity: 100, ratePerSecond: 100, durationMs: 120_000 }, "cold");

    expect(short.cache.cacheEvictions).toBeLessThan(short.misses);
    expect(long.cache.cacheEvictions / long.misses).toBeGreaterThan(0.95);
    expect(long.cache.cacheOccupancyItems).toBeCloseTo(100, 0);
  });
});
