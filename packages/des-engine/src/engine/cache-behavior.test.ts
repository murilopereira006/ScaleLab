import { calculateCacheHitRatio } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { cacheAsideInput, type CacheAsideOptions } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";

function run(options: CacheAsideOptions, cacheStart: "cold" | "warm") {
  const result = runDiscreteEventSimulation(cacheAsideInput(options), { cacheStart });
  const node = (id: string) => {
    const found = result.nodes.find((entry) => entry.nodeId === id);
    if (found === undefined) {
      throw new Error(`No node ${id}.`);
    }
    return found;
  };
  const cache = node("cache");
  return { result, node, cache, hitRatio: cache.cacheHits / cache.cacheLookups };
}

/** Time a heavy test may take on a machine that is busy with other work: 10 times its usual cost. */
const HEAVY_TEST_BUDGET_MS = 20_000;

describe("cache behavior", () => {
  it("hits as often as the Che model says once the cache is warm", () => {
    const options = { ratePerSecond: 500, keyspaceSize: 1000, zipfExponent: 1, itemCapacity: 100 };
    const expected = calculateCacheHitRatio({
      keyspaceSize: 1000,
      zipfExponent: 1,
      itemCapacity: 100,
      ttlSeconds: null,
      lookupRatePerSecond: 500,
    }).hitRatio;

    const { hitRatio } = run(options, "warm");

    // 30,000 lookups: the standard error of the proportion is below 0.003.
    expect(Math.abs(hitRatio - expected)).toBeLessThan(0.02);
  });

  it("sends only the misses on to the database, and a hit ends the path", () => {
    const { node, cache, result } = run({ durationMs: 20_000 }, "warm");
    const metrics = result.classes[0];

    expect(node("db").arrivals).toBe(cache.cacheLookups - cache.cacheHits);
    expect(cache.cacheHits).toBeGreaterThan(0);
    expect(metrics?.completed).toBe(metrics?.arrived);
  });

  it("answers hits faster than misses, so the cache lowers the mean latency", () => {
    const withCache = run({ durationMs: 20_000, dbCpuTimeMs: 20 }, "warm");
    const withoutCache = run({ durationMs: 20_000, dbCpuTimeMs: 20, itemCapacity: 0 }, "warm");

    expect(withoutCache.hitRatio).toBe(0);
    expect(withCache.result.classes[0]?.meanLatencyMs).toBeLessThan(
      withoutCache.result.classes[0]?.meanLatencyMs ?? 0,
    );
  });

  it("starts cold and warms up: the first lookups miss more than a warm cache would", () => {
    const short = { ratePerSecond: 200, durationMs: 4000 };
    const cold = run(short, "cold");
    const warm = run(short, "warm");

    expect(cold.hitRatio).toBeGreaterThan(0);
    expect(cold.hitRatio).toBeLessThan(warm.hitRatio - 0.05);
  });

  // Two runs of 120 virtual seconds: about 1.5 to 2.5 s on a free machine, which is the work of
  // the test and not a flaw. The budget is a multiple of that for a machine that is shared; the
  // cost itself was cut where it was (see docs/benchmarks/des-engine.md).
  it("ends up as good as a warm cache in a long run", { timeout: HEAVY_TEST_BUDGET_MS }, () => {
    const long = { ratePerSecond: 500, durationMs: 120_000 };
    const cold = run(long, "cold");
    const warm = run(long, "warm");

    expect(Math.abs(cold.hitRatio - warm.hitRatio)).toBeLessThan(0.02);
  });

  it("misses everything when the cache has no room for an item", () => {
    const { hitRatio, cache } = run({ itemCapacity: 0, durationMs: 5000 }, "warm");

    expect(cache.cacheLookups).toBeGreaterThan(0);
    expect(hitRatio).toBe(0);
  });

  it("is limited by the TTL when items expire before they are asked for again", () => {
    // Keys are asked for rarely (low rate, many keys) and live only 100 ms.
    const withTtl = run(
      {
        ratePerSecond: 50,
        keyspaceSize: 100_000,
        itemCapacity: 100_000,
        ttlMs: 100,
        durationMs: 60_000,
      },
      "warm",
    );
    const withoutTtl = run(
      {
        ratePerSecond: 50,
        keyspaceSize: 100_000,
        itemCapacity: 100_000,
        ttlMs: null,
        durationMs: 60_000,
      },
      "warm",
    );

    expect(withTtl.hitRatio).toBeLessThan(withoutTtl.hitRatio);
  });
});
