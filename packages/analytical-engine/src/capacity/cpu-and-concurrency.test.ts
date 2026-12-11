import type { SimulationNode } from "@scalelab/simulation-core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  calculateConcurrencyDemand,
  calculateConcurrencySlots,
  calculateCpuCapacity,
  calculateCpuDemand,
  calculateWaitingRoom,
  createResourceUsage,
} from "./index";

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

describe("demand", () => {
  it("expresses CPU demand in cores", () => {
    expect(calculateCpuDemand(200, 5)).toBe(1);
  });

  it("applies Little's law to slots: waiting for a dependency still holds a slot", () => {
    // 100 requests per second, each holding a slot for 250 ms, keep 25 slots busy on average.
    expect(calculateConcurrencyDemand(100, 250)).toBe(25);
  });

  it("scales linearly with the arrival rate", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.001, max: 1e5, noNaN: true }),
        fc.double({ min: 0.001, max: 1e3, noNaN: true }),
        fc.double({ min: 1.1, max: 10, noNaN: true }),
        (rate, timeMs, factor) => {
          expect(calculateCpuDemand(rate * factor, timeMs)).toBeCloseTo(
            calculateCpuDemand(rate, timeMs) * factor,
            6,
          );
          expect(calculateConcurrencyDemand(rate * factor, timeMs)).toBeCloseTo(
            calculateConcurrencyDemand(rate, timeMs) * factor,
            6,
          );
        },
      ),
    );
  });
});

describe("createResourceUsage", () => {
  it("computes utilization and status from demand and capacity", () => {
    const usage = createResourceUsage("cpu", 3, { kind: "bounded", value: 4 }, "cores");

    expect(usage).toMatchObject({
      resource: "cpu",
      utilization: 0.75,
      status: "high",
      unit: "cores",
    });
  });

  it("reports saturation when demand exceeds capacity", () => {
    expect(createResourceUsage("cpu", 5, { kind: "bounded", value: 4 }, "cores").status).toBe(
      "saturated",
    );
  });
});
