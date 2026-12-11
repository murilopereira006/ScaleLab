import type { SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { calculateConcurrencyDemand } from "../capacity";
import { GraphIndex } from "../graph";
import { buildCallTree } from "./call-tree";
import { calculateHoldTimes } from "./hold-time";

const base = { name: "N", hostId: null, resourceLimits: {} } as const;
const edge = (source: string, target: string, latencyMs = 1) =>
  ({
    id: `${source}-${target}`,
    sourceNodeId: source,
    targetNodeId: target,
    connection: {
      protocol: "http",
      latencyMs,
      timeoutMs: null,
      maxRetries: 0,
      retryBackoff: "none",
      retryBackoffBaseMs: 0,
      retryJitterRatio: 0,
      propagateDeadline: false,
    },
  }) as const;

const nodes: SimulationInput["nodes"] = [
  { ...base, id: "client", kind: "traffic-generator" },
  { ...base, id: "lb", kind: "load-balancer", strategy: "round-robin" },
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
    id: "cache",
    kind: "cache",
    keyspaceSize: 10,
    zipfExponent: 1,
    itemSizeBytes: 1,
    memoryBytes: 10,
    ttlMs: null,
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
  { ...base, id: "queue", kind: "message-queue", maxMessages: 100, retentionMs: 1000 },
  {
    ...base,
    id: "worker",
    kind: "worker",
    replicas: 1,
    coresPerReplica: 1,
    concurrencyPerReplica: 2,
  },
];
const edges = [
  edge("client", "lb", 2),
  edge("lb", "api", 3),
  edge("api", "cache", 1),
  edge("api", "db", 4),
  edge("api", "queue", 1),
  edge("queue", "worker", 1),
  edge("worker", "db", 4),
];
const graph = new GraphIndex({ nodes, edges });
const step = (nodeId: string) => ({ nodeId, cpuTimeMs: 1, diskIops: 0, connectionHoldTimeMs: 0 });

describe("GraphIndex.findRoute", () => {
  it("finds a direct connection and adds its latency", () => {
    expect(graph.findRoute("api", "db")).toEqual({ loadBalancerIds: [], latencyMs: 4 });
  });

  it("goes through a load balancer without listing it as a step", () => {
    expect(graph.findRoute("client", "api")).toEqual({ loadBalancerIds: ["lb"], latencyMs: 5 });
  });

  it("does not cross components that are not load balancers", () => {
    expect(graph.findRoute("client", "db")).toBeNull();
  });

  it("does not run against the direction of a connection", () => {
    expect(graph.findRoute("db", "api")).toBeNull();
  });
});

describe("buildCallTree", () => {
  it("makes the application server the caller of both the cache and the database", () => {
    const tree = buildCallTree([step("api"), step("cache"), step("db")], graph, ["client"]);

    expect(tree.map((entry) => entry.parentIndex)).toEqual([null, 0, 0]);
    expect(tree[0]).toMatchObject({ routeLatencyMs: 5, loadBalancerIds: ["lb"] });
  });

  it("marks the work behind a queue as asynchronous", () => {
    const tree = buildCallTree([step("api"), step("queue"), step("worker"), step("db")], graph, [
      "client",
    ]);

    expect(tree.map((entry) => [entry.parentIndex, entry.isAsynchronous])).toEqual([
      [null, false],
      [0, false],
      [1, true],
      [2, false],
    ]);
  });

  it("leaves a step with no connection without a caller", () => {
    const [orphan] = buildCallTree([step("db")], graph, ["client"]);

    expect(orphan).toMatchObject({ parentIndex: null, routeLatencyMs: 0 });
  });
});

describe("calculateHoldTimes", () => {
  it("adds the time of a dependency and the call latency to the caller's hold time", () => {
    const tree = buildCallTree([step("api"), step("db")], graph, ["client"]);

    const holds = calculateHoldTimes(tree, [
      { ownTimeMs: 10, probabilityGivenParent: 1 },
      { ownTimeMs: 20, probabilityGivenParent: 1 },
    ]);

    // The API keeps its slot while the database works: 10 + 4 (latency) + 20.
    expect(holds).toEqual([34, 20]);
  });

  it("weights a dependency by the probability that it is called", () => {
    const tree = buildCallTree([step("api"), step("cache"), step("db")], graph, ["client"]);

    const holds = calculateHoldTimes(tree, [
      { ownTimeMs: 10, probabilityGivenParent: 1 },
      { ownTimeMs: 1, probabilityGivenParent: 1 },
      { ownTimeMs: 20, probabilityGivenParent: 0.25 },
    ]);

    // 10 + (1 + 1) for the cache + 0.25 * (4 + 20) for the database.
    expect(holds[0]).toBeCloseTo(18, 10);
  });

  it("does not make a caller wait for asynchronous work", () => {
    const tree = buildCallTree([step("api"), step("queue"), step("worker")], graph, ["client"]);

    const holds = calculateHoldTimes(tree, [
      { ownTimeMs: 10, probabilityGivenParent: 1 },
      { ownTimeMs: 2, probabilityGivenParent: 1 },
      { ownTimeMs: 500, probabilityGivenParent: 1 },
    ]);

    // The API only waits for the publish; the worker's 500 ms is a job of its own.
    expect(holds[0]).toBe(10 + 1 + 2);
    expect(holds[2]).toBe(500);
  });

  it("keeps a slot busy for the whole wait, which Little's law turns into slot demand", () => {
    const tree = buildCallTree([step("api"), step("db")], graph, ["client"]);
    const [apiHold] = calculateHoldTimes(tree, [
      { ownTimeMs: 5, probabilityGivenParent: 1 },
      { ownTimeMs: 95, probabilityGivenParent: 1 },
    ]);

    // 100 requests per second, each holding a slot for 5 + 4 + 95 ms, occupy 10.4 slots, while
    // the CPU demand of the same API is only 100 * 5 ms = 0.5 cores.
    expect(calculateConcurrencyDemand(100, apiHold ?? 0)).toBeCloseTo(10.4, 10);
  });

  it("counts the time a callee waits for its own slot as time its caller keeps waiting", () => {
    const tree = buildCallTree([step("api"), step("db")], graph, ["client"]);

    const holds = calculateHoldTimes(tree, [
      { ownTimeMs: 10, probabilityGivenParent: 1 },
      { ownTimeMs: 20, probabilityGivenParent: 1, queueingDelayMs: 7 },
    ]);

    // The callee's hold does not include its wait, but the caller's does: 10 + 4 + 7 + 20.
    expect(holds).toEqual([41, 20]);
  });

  it("ignores a callee that is never called, even if its time is infinite", () => {
    const tree = buildCallTree([step("api"), step("db")], graph, ["client"]);

    const holds = calculateHoldTimes(tree, [
      { ownTimeMs: 10, probabilityGivenParent: 1 },
      { ownTimeMs: Number.POSITIVE_INFINITY, probabilityGivenParent: 0 },
    ]);

    expect(holds[0]).toBe(10);
  });

  it("returns the own time of every step when nothing is called", () => {
    const tree = buildCallTree([step("db")], graph, ["client"]);

    expect(calculateHoldTimes(tree, [{ ownTimeMs: 7, probabilityGivenParent: 1 }])).toEqual([7]);
  });
});
