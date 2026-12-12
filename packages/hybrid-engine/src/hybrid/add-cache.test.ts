import {
  InterventionLog,
  ValidationError,
  calculateExpectedRequests,
  type Intervention,
  type SimulationInput,
} from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { HybridSession, runHybridSimulation } from "./hybrid-simulation";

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
const link = (id: string, from: string, to: string) => ({
  id,
  sourceNodeId: from,
  targetNodeId: to,
  connection,
});
const step = (nodeId: string, cpuTimeMs: number) => ({
  nodeId: nodeId as never,
  cpuTimeMs,
  diskIops: 0,
  connectionHoldTimeMs: 0,
});

/** An application server in front of a database that is busy: 150 queries a second of 10 ms on 2 cores. */
function stack(seed = 3): SimulationInput {
  return {
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      {
        ...base,
        id: "api",
        kind: "application-server",
        replicas: 1,
        coresPerReplica: 8,
        maxConcurrencyPerReplica: 400,
        maxQueueLengthPerReplica: 400,
      },
      {
        ...base,
        id: "db",
        kind: "sql-database",
        maxConnections: 100,
        cpuCores: 2,
        diskIops: 1_000_000,
        storageBytes: 1e12,
      },
    ],
    edges: [link("e1", "client", "api"), link("e2", "api", "db")],
    requestClasses: [
      {
        id: "read" as never,
        name: "read",
        clientTimeoutMs: 5000,
        steps: [step("api", 1), step("db", 10)],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: 150 },
      durationMs: 20_000,
      classMix: [{ requestClassId: "read" as never, weight: 1 }],
      arrivalModel: "poisson",
    },
    seed,
  };
}

const addCache = (at: number, overrides: object = {}): Intervention =>
  ({
    id: "cache-in",
    atVirtualTimeMs: at,
    action: {
      kind: "add-cache",
      nodeId: "cache",
      name: "Cache",
      afterNodeId: "api",
      beforeNodeId: "db",
      cpuTimeMs: 0.1,
      keyspaceSize: 1000,
      zipfExponent: 1,
      itemSizeBytes: 1000,
      memoryBytes: 500_000,
      ttlMs: null,
      ...overrides,
    },
  }) as unknown as Intervention;

const options = (log: InterventionLog) => ({ interventions: log, stepMs: 500 });
const dbArrivals = (
  frames: ReturnType<typeof runHybridSimulation>["frames"],
  from: number,
  to: number,
) =>
  frames
    .filter((frame) => frame.startMs >= from && frame.endMs <= to)
    .reduce(
      (sum, frame) => sum + (frame.nodes.find((node) => node.nodeId === "db")?.arrivals ?? 0),
      0,
    );

describe("adding a cache during a hybrid run", () => {
  const log = InterventionLog.from([addCache(8000)]);
  const result = runHybridSimulation(stack(), options(log));
  const without = runHybridSimulation(stack(), { stepMs: 500 });

  it("starts the cache at the time asked and replans there", () => {
    const replan = result.replans[0];
    expect(replan?.atMs).toBe(8000);
    // The cache is a node the region did not have: the same region session goes on.
    expect(replan?.restartedRegion).toBe(false);
    expect(result.regionSegments).toHaveLength(1);
    expect(result.nodes.map((node) => node.nodeId)).toContain("cache");
    expect(without.nodes.map((node) => node.nodeId)).not.toContain("cache");
  });

  it("takes load off the database once the cache is warm, and not before it is added", () => {
    // Same arrivals before the cache: the runs are the same there.
    expect(dbArrivals(result.frames, 0, 8000)).toBeCloseTo(dbArrivals(without.frames, 0, 8000), 6);
    const before = dbArrivals(result.frames, 0, 8000) / 8;
    const settled = dbArrivals(result.frames, 14_000, 20_000) / 6;
    expect(settled).toBeLessThan(0.6 * before);
  });

  it("starts cold: the first seconds send more to the database than the settled cache does", () => {
    const first = dbArrivals(result.frames, 8000, 10_000) / 2;
    const settled = dbArrivals(result.frames, 16_000, 20_000) / 4;
    expect(first).toBeGreaterThan(1.15 * settled);
  });

  it("keeps every request: the same ones arrive, and none is invented or lost", () => {
    const expected = calculateExpectedRequests(stack().workload.profile, 20_000);
    const total = result.frames.reduce((sum, frame) => sum + (frame.classes[0]?.requests ?? 0), 0);
    expect(total).toBeCloseTo(expected, 6);
    for (const frame of result.frames) {
      const entry = frame.classes[0];
      expect(entry?.completed).toBeLessThanOrEqual((entry?.requests ?? 0) + 1e-9);
      expect(entry?.completed).toBeGreaterThanOrEqual(0);
    }
    expect(result.classes[0]?.requests).toBeCloseTo(expected, 6);
  });

  it("is the same run for the same seed and log, and a different one for another seed", () => {
    const again = runHybridSimulation(stack(), options(InterventionLog.from([addCache(8000)])));
    expect(again.frames).toEqual(result.frames);
    expect(again.classes).toEqual(result.classes);
    expect(again.replans).toEqual(result.replans);
    const other = runHybridSimulation(stack(4), options(log));
    expect(other.frames).not.toEqual(result.frames);
  });

  it("gives, when stepped and when run whole, the same result", () => {
    const session = new HybridSession(stack(), options(log));
    let count = 0;
    while (session.step() !== null) {
      count += 1;
    }
    expect(count).toBe(result.frames.length);
    expect(session.finish().frames).toEqual(result.frames);
  });
});

describe("a cache added with a session in hand", () => {
  it("is taken at the next step when sent late, and the log keeps it", () => {
    const session = new HybridSession(stack(), { stepMs: 500 });
    for (let index = 0; index < 4; index += 1) {
      session.step();
    }
    session.intervene(addCache(0));
    session.step();
    const finished = session.finish();
    expect(finished.interventions.map((entry) => entry.id)).toEqual(["cache-in"]);
    expect(finished.replans[0]?.atMs).toBe(2000);
  });

  it("refuses a cache that has no place in the architecture", () => {
    const session = new HybridSession(stack(), { stepMs: 500 });
    expect(() => {
      session.intervene(addCache(0, { beforeNodeId: "client" }));
    }).toThrow(ValidationError);
    expect(() => {
      session.intervene(addCache(0, { nodeId: "db" }));
    }).toThrow(ValidationError);
  });
});
