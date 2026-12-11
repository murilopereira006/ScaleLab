import type { SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";
import { GraphIndex } from "../graph";
import { propagateFlow } from "./propagate-flow";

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
  edge("client", "lb"),
  edge("lb", "api"),
  edge("api", "cache"),
  edge("api", "db"),
  edge("api", "queue"),
  edge("queue", "worker"),
  edge("worker", "db"),
];
const graph = new GraphIndex({ nodes, edges });

function createInput(
  classes: { id: string; steps: string[]; weight: number }[],
  rate = 100,
): SimulationInput {
  return {
    nodes,
    edges,
    requestClasses: classes.map((entry) => ({
      id: entry.id as never,
      name: entry.id,
      clientTimeoutMs: 1000,
      steps: entry.steps.map((nodeId) => ({
        nodeId: nodeId as never,
        cpuTimeMs: 1,
        diskIops: 0,
        connectionHoldTimeMs: 0,
      })),
    })),
    workload: {
      profile: { kind: "constant", requestsPerSecond: rate },
      durationMs: 60_000,
      classMix: classes.map((entry) => ({
        requestClassId: entry.id as never,
        weight: entry.weight,
      })),
      arrivalModel: "poisson",
    },
    seed: 1,
  };
}

describe("propagateFlow", () => {
  it("gives every step of a straight path the full rate of the class", () => {
    const flow = propagateFlow(
      createInput([{ id: "read", steps: ["api", "db"], weight: 1 }]),
      graph,
      new Map(),
    );

    expect(flow.classes[0]?.steps.map((step) => step.arrivalRatePerSecond)).toEqual([100, 100]);
    expect(flow.nodeArrivalRates.get("db")).toBe(100);
  });

  it("splits the rate between classes by weight", () => {
    const flow = propagateFlow(
      createInput([
        { id: "read", steps: ["api"], weight: 9 },
        { id: "write", steps: ["api", "db"], weight: 1 },
      ]),
      graph,
      new Map(),
    );

    expect(flow.classes.map((entry) => entry.arrivalRatePerSecond)).toEqual([90, 10]);
    expect(flow.nodeArrivalRates.get("api")).toBe(100);
    expect(flow.nodeArrivalRates.get("db")).toBe(10);
  });

  it("uses the peak of the workload profile as the operating rate", () => {
    const input = createInput([{ id: "read", steps: ["api"], weight: 1 }]);
    const withRamp: SimulationInput = {
      ...input,
      workload: {
        ...input.workload,
        profile: { kind: "ramp", startRequestsPerSecond: 10, endRequestsPerSecond: 300 },
      },
    };

    expect(propagateFlow(withRamp, graph, new Map()).operatingRatePerSecond).toBe(300);
  });

  it("stops the flow at a cache in proportion to its hit ratio", () => {
    const flow = propagateFlow(
      createInput([{ id: "read", steps: ["api", "cache", "db"], weight: 1 }]),
      graph,
      new Map([["cache", 0.8]]),
    );

    const [api, cache, db] = flow.classes[0]?.steps ?? [];
    expect(api?.arrivalRatePerSecond).toBe(100);
    expect(cache?.arrivalRatePerSecond).toBe(100);
    expect(db?.arrivalRatePerSecond).toBeCloseTo(20, 10);
    expect(db?.probabilityGivenParent).toBeCloseTo(0.2, 10);
  });

  it("chains caches: a request must miss every cache to go further", () => {
    const flow = propagateFlow(
      createInput([{ id: "read", steps: ["api", "cache", "cache", "db"], weight: 1 }]),
      graph,
      new Map([["cache", 0.5]]),
    );

    expect(flow.classes[0]?.steps.map((step) => step.reachProbability)).toEqual([1, 1, 0.5, 0.25]);
  });

  it("counts traffic through a load balancer without making it a step", () => {
    const flow = propagateFlow(
      createInput([{ id: "read", steps: ["api"], weight: 1 }]),
      graph,
      new Map(),
    );

    expect(flow.loadBalancerRates.get("lb")).toBe(100);
    expect(flow.nodeArrivalRates.has("lb")).toBe(false);
  });

  it("sends one job to the worker for every message published", () => {
    const flow = propagateFlow(
      createInput([{ id: "order", steps: ["api", "queue", "worker", "db"], weight: 1 }]),
      graph,
      new Map(),
    );

    expect(flow.nodeArrivalRates.get("queue")).toBe(100);
    expect(flow.nodeArrivalRates.get("worker")).toBe(100);
    expect(flow.nodeArrivalRates.get("db")).toBe(100);
  });

  it("gives a class that is not in the mix no traffic", () => {
    const input = createInput([
      { id: "read", steps: ["api"], weight: 1 },
      { id: "unused", steps: ["db"], weight: 1 },
    ]);
    const onlyRead: SimulationInput = {
      ...input,
      workload: { ...input.workload, classMix: input.workload.classMix.slice(0, 1) },
    };

    const flow = propagateFlow(onlyRead, graph, new Map());

    expect(flow.classes[1]?.arrivalRatePerSecond).toBe(0);
    expect(flow.nodeArrivalRates.get("db") ?? 0).toBe(0);
  });

  it("conserves the total: the arrivals of the first steps add up to the operating rate", () => {
    const flow = propagateFlow(
      createInput(
        [
          { id: "a", steps: ["api"], weight: 3 },
          { id: "b", steps: ["api"], weight: 5 },
          { id: "c", steps: ["api"], weight: 2 },
        ],
        250,
      ),
      graph,
      new Map(),
    );

    const total = flow.classes.reduce(
      (sum, entry) => sum + (entry.steps[0]?.arrivalRatePerSecond ?? 0),
      0,
    );
    expect(total).toBeCloseTo(250, 10);
  });
});
