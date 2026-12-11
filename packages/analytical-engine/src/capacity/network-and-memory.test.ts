import type { SimulationNode } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import {
  calculateCacheItemCapacity,
  calculateCacheNetworkDemand,
  calculateCacheWorkingSetBytes,
  calculateHostMemoryDemand,
  calculateMemoryCapacity,
  calculateNetworkCapacity,
} from "./index";

const base = { id: "n", name: "N", hostId: null, resourceLimits: {} } as const;
const server: SimulationNode = {
  ...base,
  id: "server",
  kind: "physical-server",
  cpuCores: 8,
  memoryBytes: 16e9,
  diskCapacityBytes: 1e12,
  diskIops: 3000,
  networkBandwidthBitsPerSecond: 1e9,
};
const cache = (id: string, hostId: string | null, memoryBytes: number): SimulationNode => ({
  ...base,
  id,
  hostId,
  kind: "cache",
  keyspaceSize: 1_000_000,
  zipfExponent: 1,
  itemSizeBytes: 1000,
  memoryBytes,
  ttlMs: null,
});

describe("network and memory capacity", () => {
  it("gives a link only to physical servers", () => {
    expect(calculateNetworkCapacity(server)).toEqual({ kind: "bounded", value: 1e9 });
    expect(calculateNetworkCapacity(cache("c", null, 1e9))).toBeNull();
  });

  it("is lowered by a cap on the server and never raised by it", () => {
    const capped = {
      ...server,
      resourceLimits: { networkBandwidthBitsPerSecond: 1e8, memoryBytes: 32e9 },
    } as SimulationNode;

    expect(calculateNetworkCapacity(capped)).toEqual({ kind: "bounded", value: 1e8 });
    expect(calculateMemoryCapacity(capped)).toEqual({ kind: "bounded", value: 16e9 });
  });

  it("bounds a cache by its memory and leaves compute nodes without a memory model", () => {
    expect(calculateMemoryCapacity(cache("c", null, 5e8))).toEqual({ kind: "bounded", value: 5e8 });
    expect(calculateMemoryCapacity({ ...base, kind: "traffic-generator" })).toBeNull();
  });
});

describe("cache sizing", () => {
  it("compares the working set with the number of items that fit", () => {
    const nodeCache = cache("c", null, 100e6);

    expect(calculateCacheWorkingSetBytes({ keyspaceSize: 1_000_000, itemSizeBytes: 1000 })).toBe(
      1e9,
    );
    expect(
      calculateCacheItemCapacity({ memoryBytes: 100e6, itemSizeBytes: 1000, resourceLimits: {} }),
    ).toBe(100_000);
    expect(nodeCache.kind).toBe("cache");
  });

  it("respects a memory cap on the cache", () => {
    expect(
      calculateCacheItemCapacity({
        memoryBytes: 100e6,
        itemSizeBytes: 1000,
        resourceLimits: { memoryBytes: 10e6 },
      }),
    ).toBe(10_000);
  });

  it("counts only hits as traffic leaving the cache, in bits", () => {
    // 1000 lookups/s, 80% hits, 1 kB items: 800 kB/s = 6.4 Mbit/s.
    expect(calculateCacheNetworkDemand(1000, 0.8, 1000)).toBe(6_400_000);
    expect(calculateCacheNetworkDemand(1000, 0, 1000)).toBe(0);
  });
});

describe("calculateHostMemoryDemand", () => {
  it("adds up the memory of the caches nested in the host and ignores the others", () => {
    const nodes = [
      server,
      cache("a", "server", 2e9),
      cache("b", "server", 3e9),
      cache("outside", null, 9e9),
    ];

    expect(calculateHostMemoryDemand("server", nodes)).toBe(5e9);
  });

  it("is zero for a host without caches", () => {
    expect(calculateHostMemoryDemand("server", [server])).toBe(0);
  });
});
