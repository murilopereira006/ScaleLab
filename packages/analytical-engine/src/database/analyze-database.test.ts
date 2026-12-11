import { describe, expect, it } from "vitest";
import { analyzeDatabase, type DatabaseNode, type DatabaseStepLoad } from "./index";

const database: DatabaseNode = {
  id: "db",
  name: "DB",
  hostId: null,
  resourceLimits: {},
  kind: "sql-database",
  maxConnections: 100,
  cpuCores: 4,
  diskIops: 3000,
  storageBytes: 1e12,
};

const pointRead: DatabaseStepLoad = {
  ratePerSecond: 800,
  cpuTimeMs: 1,
  diskIops: 0.2,
  connectionHoldTimeMs: 2,
  queryType: "point-read",
};
const write: DatabaseStepLoad = {
  ratePerSecond: 100,
  cpuTimeMs: 4,
  diskIops: 3,
  connectionHoldTimeMs: 10,
  queryType: "write",
};

describe("analyzeDatabase", () => {
  it("breaks the cost down by type of query", () => {
    const analysis = analyzeDatabase(database, [pointRead, write]);

    const [reads, writes] = analysis.byQueryType;
    expect(reads).toMatchObject({ queryType: "point-read", ratePerSecond: 800 });
    expect(reads?.cpuCores).toBeCloseTo(0.8, 12);
    expect(reads?.diskIops).toBeCloseTo(160, 12);
    expect(reads?.connectionsInUse).toBeCloseTo(1.6, 12);
    expect(writes?.cpuCores).toBeCloseTo(0.4, 12);
    expect(writes?.diskIops).toBe(300);
    expect(writes?.connectionsInUse).toBeCloseTo(1, 12);
  });

  it("makes a write cost far more per query than a point read", () => {
    const [reads, writes] = analyzeDatabase(database, [pointRead, write]).byQueryType;

    const perQuery = (load: typeof reads) => (load?.cpuCores ?? 0) / (load?.ratePerSecond ?? 1);
    expect(perQuery(writes)).toBeGreaterThan(perQuery(reads) * 3);
  });

  it("measures the three limits against the database's capacity", () => {
    const analysis = analyzeDatabase(database, [pointRead, write]);

    expect(analysis.cpu.unit).toBe("cores");
    expect(analysis.cpu.utilization).toBeCloseTo(0.3, 10);
    expect(analysis.diskIops.utilization).toBeCloseTo(460 / 3000, 10);
    expect(analysis.connections.utilization).toBeCloseTo(2.6 / 100, 10);
  });

  it("adds the per-type costs back up to the totals", () => {
    const analysis = analyzeDatabase(database, [
      pointRead,
      write,
      { ...pointRead, queryType: null },
    ]);

    const cpu = analysis.byQueryType.reduce((sum, entry) => sum + entry.cpuCores, 0);
    const connections = analysis.byQueryType.reduce(
      (sum, entry) => sum + entry.connectionsInUse,
      0,
    );
    expect(cpu).toBeCloseTo(analysis.cpu.demand, 12);
    expect(connections).toBeCloseTo(analysis.connections.demand, 12);
    expect(analysis.byQueryType.map((entry) => entry.queryType)).toEqual([
      "point-read",
      "write",
      "unspecified",
    ]);
  });

  it("exhausts the connection pool when queries hold connections too long", () => {
    const slowWrites: DatabaseStepLoad = {
      ...write,
      ratePerSecond: 2000,
      connectionHoldTimeMs: 100,
    };

    const analysis = analyzeDatabase(database, [slowWrites]);

    // 2000 per second holding a connection for 0.1 s need 200 connections; the pool has 100.
    expect(analysis.connections.demand).toBeCloseTo(200, 10);
    expect(analysis.connections.status).toBe("saturated");
    expect(analysis.connectionWaitMs).toBe(Number.POSITIVE_INFINITY);
  });

  it("makes queries wait for a connection as the pool fills up", () => {
    const wait = (rate: number) =>
      analyzeDatabase(database, [{ ...write, ratePerSecond: rate }]).connectionWaitMs;

    expect(wait(1000)).toBeLessThan(wait(9000));
    expect(wait(9000)).toBeGreaterThan(0);
    expect(wait(100)).toBeCloseTo(0, 6);
  });

  it("is limited by IOPS even when CPU and connections are fine", () => {
    const heavyIo: DatabaseStepLoad = {
      ratePerSecond: 500,
      cpuTimeMs: 0.1,
      diskIops: 10,
      connectionHoldTimeMs: 1,
      queryType: "range-read",
    };

    const analysis = analyzeDatabase(database, [heavyIo]);

    expect(analysis.diskIops.status).toBe("saturated");
    expect(analysis.cpu.status).toBe("ok");
  });

  it("respects a cap on the disk set for a nested database", () => {
    const capped: DatabaseNode = { ...database, resourceLimits: { diskIops: 1000 } };

    expect(analyzeDatabase(capped, [write]).diskIops.capacity).toEqual({
      kind: "bounded",
      value: 1000,
    });
  });

  it("is idle without queries", () => {
    const analysis = analyzeDatabase(database, []);

    expect(analysis.byQueryType).toEqual([]);
    expect(analysis.cpu.status).toBe("idle");
    expect(analysis.connectionWaitMs).toBe(0);
  });
});
