import type { SimulationNode } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import {
  analyzeHostContention,
  applyHostSlowdown,
  stretchServiceTime,
  type NodeSharedDemand,
} from "./index";

const base = { name: "N", resourceLimits: {} } as const;
const host: SimulationNode = {
  ...base,
  id: "host",
  hostId: null,
  kind: "physical-server",
  cpuCores: 4,
  memoryBytes: 8e9,
  diskCapacityBytes: 1e12,
  diskIops: 1000,
  networkBandwidthBitsPerSecond: 1e9,
};
const nested = (id: string, hostId: string | null): SimulationNode => ({
  ...base,
  id,
  hostId,
  kind: "application-server",
  replicas: 1,
  coresPerReplica: 4,
  maxConcurrencyPerReplica: 10,
  maxQueueLengthPerReplica: 0,
});
const demand = (
  nodeId: string,
  cpuCores: number,
  diskIops = 0,
  networkBitsPerSecond = 0,
): NodeSharedDemand => ({
  nodeId,
  cpuCores,
  diskIops,
  networkBitsPerSecond,
});

const nodes = [host, nested("a", "host"), nested("b", "host"), nested("outside", null)];

describe("analyzeHostContention", () => {
  it("adds up the demand of the nested nodes only", () => {
    const result = analyzeHostContention(host, nodes, [
      demand("a", 1),
      demand("b", 1.5),
      demand("outside", 10),
    ]);

    const cpu = result?.pools.find((pool) => pool.resource === "cpu");
    expect(cpu?.demand).toBe(2.5);
    expect(cpu?.utilization).toBeCloseTo(0.625, 12);
  });

  it("does not slow anyone down while the host has room", () => {
    const result = analyzeHostContention(host, nodes, [demand("a", 1), demand("b", 1)]);

    expect(result?.slowdown).toBe(1);
  });

  it("slows everyone down by demand over capacity once the host is oversubscribed", () => {
    const result = analyzeHostContention(host, nodes, [demand("a", 3), demand("b", 3)]);

    expect(result?.slowdown).toBeCloseTo(1.5, 12);
  });

  it("follows the tightest shared resource", () => {
    const result = analyzeHostContention(host, nodes, [demand("a", 1, 1500), demand("b", 1, 500)]);

    // The CPU is at 50% but the disk asks for 2000 IOPS of 1000.
    expect(result?.slowdown).toBeCloseTo(2, 12);
  });

  it("treats the network as a shared pool in bits per second", () => {
    const result = analyzeHostContention(host, nodes, [
      demand("a", 0, 0, 6e8),
      demand("b", 0, 0, 6e8),
    ]);

    expect(result?.slowdown).toBeCloseTo(1.2, 12);
  });

  it("reports memory overcommit as saturation without slowing the processors", () => {
    const cacheNodes: SimulationNode[] = [
      host,
      {
        ...base,
        id: "c1",
        hostId: "host",
        kind: "cache",
        keyspaceSize: 10,
        zipfExponent: 1,
        itemSizeBytes: 1,
        memoryBytes: 6e9,
        ttlMs: null,
      },
      {
        ...base,
        id: "c2",
        hostId: "host",
        kind: "cache",
        keyspaceSize: 10,
        zipfExponent: 1,
        itemSizeBytes: 1,
        memoryBytes: 6e9,
        ttlMs: null,
      },
    ];

    const result = analyzeHostContention(host, cacheNodes, []);

    const memory = result?.pools.find((pool) => pool.resource === "memory");
    expect(memory?.status).toBe("saturated");
    expect(result?.slowdown).toBe(1);
  });

  it("respects a cap placed on the host itself", () => {
    const capped: SimulationNode = { ...host, resourceLimits: { cpuCores: 2 } };

    const result = analyzeHostContention(capped, [capped, nested("a", "host")], [demand("a", 3)]);

    expect(result?.slowdown).toBeCloseTo(1.5, 12);
  });

  it("is null for something that is not a physical server", () => {
    expect(analyzeHostContention(nested("a", null), nodes, [])).toBeNull();
  });

  it("scales with demand: doubling every demand doubles the slowdown once saturated", () => {
    const first =
      analyzeHostContention(host, nodes, [demand("a", 3), demand("b", 3)])?.slowdown ?? 0;
    const second =
      analyzeHostContention(host, nodes, [demand("a", 6), demand("b", 6)])?.slowdown ?? 0;

    expect(second).toBeCloseTo(first * 2, 12);
  });
});

describe("slowdown helpers", () => {
  it("makes a node on a saturated host at least as loaded as the host", () => {
    expect(applyHostSlowdown(0.2, 1.5)).toBe(1.5);
    expect(applyHostSlowdown(0.9, 1.5)).toBe(1.5);
    expect(applyHostSlowdown(2, 1.5)).toBe(2);
  });

  it("leaves utilization alone when the host is not saturated", () => {
    expect(applyHostSlowdown(0.4, 1)).toBe(0.4);
  });

  it("stretches service time only when there is a slowdown", () => {
    expect(stretchServiceTime(10, 1)).toBe(10);
    expect(stretchServiceTime(10, 2.5)).toBe(25);
    expect(stretchServiceTime(10, 0.5)).toBe(10);
  });
});
