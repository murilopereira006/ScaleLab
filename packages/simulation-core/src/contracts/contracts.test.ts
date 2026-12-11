import { describe, expect, it } from "vitest";
import {
  HIGH_UTILIZATION_THRESHOLD,
  UNBOUNDED_CAPACITY,
  boundedCapacity,
  calculateUtilization,
  classifyUtilization,
  simulationInputSchema,
  simulationNodeSchema,
} from "./index";

describe("capacity", () => {
  it("never treats a missing limit as infinite", () => {
    expect(() => boundedCapacity(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => boundedCapacity(-1)).toThrow(RangeError);
    expect(UNBOUNDED_CAPACITY).toEqual({ kind: "unbounded" });
  });

  it("divides demand by a bounded capacity", () => {
    expect(calculateUtilization(3, boundedCapacity(4))).toBe(0.75);
  });

  it("reports an unbounded resource as unloaded and a zero capacity as overloaded", () => {
    expect(calculateUtilization(1_000_000, UNBOUNDED_CAPACITY)).toBe(0);
    expect(calculateUtilization(1, boundedCapacity(0))).toBe(Number.POSITIVE_INFINITY);
    expect(calculateUtilization(0, boundedCapacity(0))).toBe(0);
  });
});

describe("classifyUtilization", () => {
  it.each([
    [0, "idle"],
    [0.3, "ok"],
    [HIGH_UTILIZATION_THRESHOLD, "high"],
    [0.99, "high"],
    [1, "saturated"],
    [4, "saturated"],
  ] as const)("%s is %s", (utilization, expected) => {
    expect(classifyUtilization(utilization)).toBe(expected);
  });
});

const baseNode = { id: "n", name: "N", hostId: null, resourceLimits: {} };

describe("simulationNodeSchema", () => {
  it("accepts every kind of node with its explicit capacities", () => {
    const nodes = [
      { ...baseNode, kind: "traffic-generator" },
      {
        ...baseNode,
        kind: "application-server",
        replicas: 2,
        coresPerReplica: 2,
        maxConcurrencyPerReplica: 50,
        maxQueueLengthPerReplica: 10,
      },
      {
        ...baseNode,
        kind: "cache",
        keyspaceSize: 1000,
        zipfExponent: 1,
        itemSizeBytes: 100,
        memoryBytes: 1e6,
        ttlMs: null,
      },
    ];

    nodes.forEach((node) => {
      expect(simulationNodeSchema.safeParse(node).success).toBe(true);
    });
  });

  it("rejects a node that leaves a capacity out", () => {
    const result = simulationNodeSchema.safeParse({
      ...baseNode,
      kind: "sql-database",
      maxConnections: 10,
      cpuCores: 2,
    });

    expect(result.success).toBe(false);
  });

  it("rejects an unknown kind", () => {
    expect(simulationNodeSchema.safeParse({ ...baseNode, kind: "teleporter" }).success).toBe(false);
  });
});

describe("simulationInputSchema", () => {
  it("requires at least one request class", () => {
    const result = simulationInputSchema.safeParse({
      nodes: [],
      edges: [],
      requestClasses: [],
      workload: {
        profile: { kind: "constant", requestsPerSecond: 1 },
        durationMs: 1000,
        classMix: [{ requestClassId: "r", weight: 1 }],
        arrivalModel: "poisson",
      },
      seed: 1,
    });

    expect(result.success).toBe(false);
  });
});
