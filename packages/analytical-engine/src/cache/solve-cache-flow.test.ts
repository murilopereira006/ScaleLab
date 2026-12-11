import { calculateCacheHitRatio, type SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { GraphIndex } from "../graph";
import { solveCacheFlow } from "./solve-cache-flow";

const base = { name: "N", hostId: null, resourceLimits: {} } as const;
const connection = {
  protocol: "http",
  latencyMs: 1,
  timeoutMs: null,
  maxRetries: 0,
  retryBackoff: "none",
  retryBackoffBaseMs: 0,
  retryJitterRatio: 0,
  propagateDeadline: false,
} as const;
const edge = (source: string, target: string) => ({
  id: `${source}-${target}`,
  sourceNodeId: source,
  targetNodeId: target,
  connection,
});

function createCache(
  id: string,
  memoryBytes: number,
  ttlMs: number | null = null,
): SimulationInput["nodes"][number] {
  return {
    ...base,
    id,
    kind: "cache",
    keyspaceSize: 10_000,
    zipfExponent: 1,
    itemSizeBytes: 1000,
    memoryBytes,
    ttlMs,
  };
}

function createInput(
  cacheNodes: SimulationInput["nodes"],
  steps: string[],
  rate = 400,
): SimulationInput {
  const nodes: SimulationInput["nodes"] = [
    { ...base, id: "client", kind: "traffic-generator" },
    {
      ...base,
      id: "api",
      kind: "application-server",
      replicas: 1,
      coresPerReplica: 1,
      maxConcurrencyPerReplica: 10,
      maxQueueLengthPerReplica: 0,
    },
    {
      ...base,
      id: "db",
      kind: "sql-database",
      maxConnections: 5,
      cpuCores: 1,
      diskIops: 100,
      storageBytes: 1,
    },
    ...cacheNodes,
  ];
  const edges = [
    edge("client", "api"),
    edge("api", "db"),
    ...cacheNodes.map((cache) => edge("api", cache.id)),
  ];
  return {
    nodes,
    edges,
    requestClasses: [
      {
        id: "read" as never,
        name: "read",
        clientTimeoutMs: 1000,
        steps: steps.map((nodeId) => ({
          nodeId: nodeId as never,
          cpuTimeMs: 1,
          diskIops: 0,
          connectionHoldTimeMs: 0,
        })),
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: rate },
      durationMs: 60_000,
      classMix: [{ requestClassId: "read" as never, weight: 1 }],
      arrivalModel: "poisson",
    },
    seed: 1,
  };
}

const solve = (input: SimulationInput) => solveCacheFlow(input, new GraphIndex(input));

describe("solveCacheFlow", () => {
  it("lets only the misses through to the database", () => {
    const input = createInput([createCache("cache", 1_000_000)], ["api", "cache", "db"]);

    const { flow, caches } = solve(input);

    const hitRatio = caches.get("cache")?.hitRatio ?? 0;
    expect(hitRatio).toBeGreaterThan(0.3);
    expect(hitRatio).toBeLessThan(1);
    expect(flow.nodeArrivalRates.get("cache")).toBeCloseTo(400, 8);
    expect(flow.nodeArrivalRates.get("db")).toBeCloseTo(400 * (1 - hitRatio), 8);
  });

  it("uses the hit ratio the model gives for the lookups that actually arrive", () => {
    const input = createInput([createCache("cache", 1_000_000)], ["api", "cache", "db"]);

    const { caches } = solve(input);

    const expected = calculateCacheHitRatio({
      keyspaceSize: 10_000,
      zipfExponent: 1,
      itemCapacity: 1000,
      ttlSeconds: null,
      lookupRatePerSecond: 400,
    }).hitRatio;
    expect(caches.get("cache")?.hitRatio).toBeCloseTo(expected, 10);
  });

  it("sends everything to the database when the cache has no memory", () => {
    const { flow, caches } = solve(
      createInput([createCache("cache", 100)], ["api", "cache", "db"]),
    );

    expect(caches.get("cache")?.hitRatio).toBe(0);
    expect(flow.nodeArrivalRates.get("db")).toBe(400);
  });

  it("stops all database traffic when the whole keyspace fits and nothing expires", () => {
    const { flow, caches } = solve(
      createInput([createCache("cache", 10_000_000)], ["api", "cache", "db"]),
    );

    expect(caches.get("cache")?.hitRatio).toBe(1);
    expect(caches.get("cache")?.holdsWholeKeyspace).toBe(true);
    expect(flow.nodeArrivalRates.get("db") ?? 0).toBe(0);
  });

  it("settles when caches are chained, each cache seeing only what the previous one missed", () => {
    const input = createInput(
      [createCache("l1", 500_000), createCache("l2", 2_000_000)],
      ["api", "l1", "l2", "db"],
    );

    const result = solve(input);

    expect(result.converged).toBe(true);
    const l1 = result.caches.get("l1");
    const l2 = result.caches.get("l2");
    expect(l2?.lookupRatePerSecond).toBeCloseTo(400 * (1 - (l1?.hitRatio ?? 0)), 6);
    expect(result.flow.nodeArrivalRates.get("db")).toBeCloseTo(
      400 * (1 - (l1?.hitRatio ?? 0)) * (1 - (l2?.hitRatio ?? 0)),
      6,
    );
  });

  it("reports how long a cold cache takes to warm up, shorter with more traffic", () => {
    const slow = solve(createInput([createCache("cache", 1_000_000)], ["api", "cache", "db"], 40));
    const fast = solve(
      createInput([createCache("cache", 1_000_000)], ["api", "cache", "db"], 4000),
    );

    expect(slow.caches.get("cache")?.warmUpSeconds ?? 0).toBeGreaterThan(
      fast.caches.get("cache")?.warmUpSeconds ?? 0,
    );
  });

  it("limits the hit ratio with the TTL", () => {
    const withoutTtl = solve(
      createInput([createCache("cache", 10_000_000)], ["api", "cache", "db"]),
    );
    const withTtl = solve(
      createInput([createCache("cache", 10_000_000, 500)], ["api", "cache", "db"]),
    );

    expect(withTtl.caches.get("cache")?.hitRatio ?? 1).toBeLessThan(
      withoutTtl.caches.get("cache")?.hitRatio ?? 0,
    );
  });

  it("leaves a flow without caches untouched", () => {
    const result = solve(createInput([], ["api", "db"]));

    expect(result.caches.size).toBe(0);
    expect(result.converged).toBe(true);
    expect(result.flow.nodeArrivalRates.get("db")).toBe(400);
  });
});
