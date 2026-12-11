import { describe, expect, it } from "vitest";
import type { SimulationNode } from "../contracts";
import {
  calculateConcurrencySlots,
  calculateCpuCapacity,
  calculateWaitingRoom,
} from "./node-capacity";

const base = { id: "n", name: "N", hostId: null, resourceLimits: {} } as const;
const appServer: SimulationNode = {
  ...base,
  kind: "application-server",
  replicas: 3,
  coresPerReplica: 2,
  maxConcurrencyPerReplica: 50,
  maxQueueLengthPerReplica: 20,
};

describe("calculateCpuCapacity", () => {
  it("multiplies replicas by cores for replicated nodes", () => {
    expect(calculateCpuCapacity(appServer)).toEqual({ kind: "bounded", value: 6 });
    expect(
      calculateCpuCapacity({
        ...base,
        kind: "worker",
        replicas: 2,
        coresPerReplica: 0.5,
        concurrencyPerReplica: 4,
      }),
    ).toEqual({ kind: "bounded", value: 1 });
  });

  it("uses the cores of databases and servers", () => {
    expect(
      calculateCpuCapacity({
        ...base,
        kind: "sql-database",
        maxConnections: 10,
        cpuCores: 4,
        diskIops: 100,
        storageBytes: 1,
      }),
    ).toEqual({ kind: "bounded", value: 4 });
  });

  it("is lowered by the cap given to a nested node, and never raised by it", () => {
    expect(calculateCpuCapacity({ ...appServer, resourceLimits: { cpuCores: 2 } })).toEqual({
      kind: "bounded",
      value: 2,
    });
    expect(calculateCpuCapacity({ ...appServer, resourceLimits: { cpuCores: 100 } })).toEqual({
      kind: "bounded",
      value: 6,
    });
  });

  it("is null for nodes that run no code", () => {
    expect(calculateCpuCapacity({ ...base, kind: "traffic-generator" })).toBeNull();
    expect(
      calculateCpuCapacity({ ...base, kind: "load-balancer", strategy: "round-robin" }),
    ).toBeNull();
  });
});

describe("concurrency", () => {
  it("counts slots across replicas", () => {
    expect(calculateConcurrencySlots(appServer)).toEqual({ kind: "bounded", value: 150 });
    expect(calculateWaitingRoom(appServer)).toBe(60);
  });

  it("is null for nodes without slots", () => {
    expect(calculateConcurrencySlots({ ...base, kind: "traffic-generator" })).toBeNull();
    expect(calculateWaitingRoom({ ...base, kind: "traffic-generator" })).toBeNull();
  });
});
