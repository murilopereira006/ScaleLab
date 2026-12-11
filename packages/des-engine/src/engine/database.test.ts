import { describe, expect, it } from "vitest";
import { databaseInput, type DatabaseOptions } from "../testing/scenarios";
import { runDiscreteEventSimulation } from "./discrete-event-engine";

function run(options: DatabaseOptions, connectionQueueCapacity?: number) {
  const result = runDiscreteEventSimulation(databaseInput(options), {
    serviceTime: { kind: "constant" },
    ...(connectionQueueCapacity === undefined ? {} : { connectionQueueCapacity }),
  });
  const db = result.nodes.find((node) => node.nodeId === "db");
  const metrics = result.classes[0];
  if (db === undefined || metrics === undefined) {
    throw new Error("The result is incomplete.");
  }
  const usage = (resource: string) => db.resources.find((entry) => entry.resource === resource);
  return { result, db, metrics, usage };
}

describe("database queries", () => {
  it("takes the longest of its CPU time, its connection time and its disk time", () => {
    // 10 operations on a disk that does 1000 per second take 10 ms by themselves.
    const cpuBound = run({ cpuTimeMs: 30, holdMs: 10, diskOperations: 0, ratePerSecond: 5 });
    const holdBound = run({ cpuTimeMs: 5, holdMs: 50, diskOperations: 0, ratePerSecond: 5 });
    const diskBound = run({ cpuTimeMs: 5, holdMs: 10, diskOperations: 40, ratePerSecond: 5 });

    expect(cpuBound.metrics.meanLatencyMs).toBeCloseTo(30, 6);
    expect(holdBound.metrics.meanLatencyMs).toBeCloseTo(50, 6);
    expect(diskBound.metrics.meanLatencyMs).toBeCloseTo(40, 6);
  });

  it("does not make a query wait while the pool has connections to spare", () => {
    const { db, usage } = run({ holdMs: 100, maxConnections: 5, ratePerSecond: 20 });

    expect(db.meanConnectionWaitMs).toBe(0);
    // 20 queries per second holding a connection for 100 ms keep 2 of the 5 busy.
    expect(usage("connections")?.demand).toBeGreaterThan(1.9);
    expect(usage("connections")?.demand).toBeLessThan(2.1);
  });

  it("makes queries wait when the pool is exhausted", () => {
    // 20 queries per second needing 100 ms each need 2 connections; there is one.
    const { db, metrics, usage } = run({ holdMs: 100, maxConnections: 1, ratePerSecond: 20 });

    expect(db.meanConnectionWaitMs).toBeGreaterThan(0);
    expect(metrics.meanLatencyMs).toBeGreaterThan(200);
    expect(usage("connections")?.utilization).toBeGreaterThan(0.95);
  });

  it("turns queries away when the pool and its waiting line are full", () => {
    const { db, metrics } = run({ holdMs: 100, maxConnections: 1, ratePerSecond: 50 }, 3);

    expect(db.rejections).toBeGreaterThan(0);
    expect(metrics.rejected).toBe(db.rejections);
    expect(metrics.completed + metrics.rejected).toBe(metrics.arrived);
  });

  it("does not take a connection for a query that holds none", () => {
    const { usage, metrics } = run({
      holdMs: 0,
      cpuTimeMs: 5,
      maxConnections: 1,
      ratePerSecond: 50,
    });

    expect(usage("connections")?.demand).toBe(0);
    expect(metrics.meanLatencyMs).toBeCloseTo(5, 6);
  });

  it("shares the CPU of the database among the queries running", () => {
    // 1 core, 40 queries per second of 50 ms: more work than one core can do.
    const { usage, metrics } = run({
      cpuTimeMs: 50,
      holdMs: 0,
      dbCores: 1,
      ratePerSecond: 40,
      durationMs: 5000,
    });

    expect(usage("cpu")?.utilization).toBeGreaterThan(0.95);
    expect(metrics.meanLatencyMs).toBeGreaterThan(200);
  });

  it("saturates the disk when the operations asked for exceed its IOPS", () => {
    // 100 queries per second of 15 operations on a 1000 IOPS disk: 1500 operations per second.
    const { usage, metrics } = run({
      cpuTimeMs: 0,
      holdMs: 0,
      diskOperations: 15,
      dbIops: 1000,
      ratePerSecond: 100,
      durationMs: 5000,
    });

    expect(usage("disk-iops")?.utilization).toBeGreaterThan(0.95);
    expect(metrics.meanLatencyMs).toBeGreaterThan(100);
  });

  it("uses the disk in proportion to the operations of each query", () => {
    const { usage } = run({
      cpuTimeMs: 0,
      holdMs: 0,
      diskOperations: 5,
      dbIops: 1000,
      ratePerSecond: 50,
    });

    // 50 queries x 5 operations = 250 of the 1000 operations per second.
    expect(usage("disk-iops")?.utilization).toBeGreaterThan(0.24);
    expect(usage("disk-iops")?.utilization).toBeLessThan(0.26);
  });

  it("accounts for the queries by type", () => {
    const writes = run({ queryType: "write", holdMs: 20, ratePerSecond: 10, durationMs: 2000 });
    const [entry] = writes.db.queries;

    expect(writes.db.queries).toHaveLength(1);
    expect(entry?.queryType).toBe("write");
    expect(entry?.count).toBe(writes.metrics.completed);
    expect(entry?.meanTimeMs).toBeCloseTo(20, 6);
  });
});
