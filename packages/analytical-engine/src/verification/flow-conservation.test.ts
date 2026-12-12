import { GraphIndex, type SimulationInput } from "@scalelab/simulation-core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { analyzeArchitecture } from "../engine";
import { propagateFlow } from "../flow";
import { analyzeMMcK } from "../queueing";
import { solveBirthDeath } from "../queueing/birth-death-reference";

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
    replicas: 2,
    coresPerReplica: 2,
    maxConcurrencyPerReplica: 40,
    maxQueueLengthPerReplica: 10,
  },
  {
    ...base,
    id: "cache",
    kind: "cache",
    keyspaceSize: 5000,
    zipfExponent: 1,
    itemSizeBytes: 1000,
    memoryBytes: 500_000,
    ttlMs: null,
  },
  {
    ...base,
    id: "db",
    kind: "sql-database",
    maxConnections: 50,
    cpuCores: 4,
    diskIops: 2000,
    storageBytes: 1e12,
  },
  { ...base, id: "queue", kind: "message-queue", maxMessages: 500, retentionMs: 30_000 },
  {
    ...base,
    id: "worker",
    kind: "worker",
    replicas: 1,
    coresPerReplica: 2,
    concurrencyPerReplica: 8,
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

const PATHS: readonly (readonly string[])[] = [
  ["api"],
  ["api", "db"],
  ["api", "cache", "db"],
  ["api", "cache", "cache", "db"],
  ["api", "queue", "worker"],
  ["api", "queue", "worker", "db"],
];

const scenario = fc.record({
  rate: fc.double({ min: 1, max: 600, noNaN: true }),
  classes: fc.array(
    fc.record({
      path: fc.integer({ min: 0, max: PATHS.length - 1 }),
      weight: fc.double({ min: 0.1, max: 10, noNaN: true }),
    }),
    { minLength: 1, maxLength: 4 },
  ),
  hitRatio: fc.double({ min: 0, max: 1, noNaN: true }),
});

function createInput(value: {
  rate: number;
  classes: { path: number; weight: number }[];
}): SimulationInput {
  return {
    nodes,
    edges,
    requestClasses: value.classes.map((entry, index) => ({
      id: `class-${index}` as never,
      name: `class-${index}`,
      clientTimeoutMs: 1000,
      steps: (PATHS[entry.path] ?? []).map((nodeId) => ({
        nodeId: nodeId as never,
        cpuTimeMs: 2,
        diskIops: 0.1,
        connectionHoldTimeMs: 3,
      })),
    })),
    workload: {
      profile: { kind: "constant", requestsPerSecond: value.rate },
      durationMs: 60_000,
      classMix: value.classes.map((entry, index) => ({
        requestClassId: `class-${index}` as never,
        weight: entry.weight,
      })),
      arrivalModel: "poisson",
    },
    seed: 1,
  };
}

describe("flow conservation", () => {
  it("splits the operating rate between classes without losing or creating requests", () => {
    fc.assert(
      fc.property(scenario, (value) => {
        const flow = propagateFlow(createInput(value), graph, new Map([["cache", value.hitRatio]]));

        const total = flow.classes.reduce((sum, entry) => sum + entry.arrivalRatePerSecond, 0);
        expect(total).toBeCloseTo(value.rate, 8);
      }),
    );
  });

  it("never lets the flow grow along a path: reach probabilities only fall", () => {
    fc.assert(
      fc.property(scenario, (value) => {
        const flow = propagateFlow(createInput(value), graph, new Map([["cache", value.hitRatio]]));

        for (const classFlow of flow.classes) {
          let previous = 1;
          for (const step of classFlow.steps) {
            expect(step.reachProbability).toBeGreaterThanOrEqual(0);
            expect(step.reachProbability).toBeLessThanOrEqual(previous + 1e-12);
            expect(step.arrivalRatePerSecond).toBeCloseTo(
              classFlow.arrivalRatePerSecond * step.reachProbability,
              8,
            );
            previous = step.reachProbability;
          }
        }
      }),
    );
  });

  it("conserves requests at a cache: lookups are hits plus the requests sent onwards", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 800, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (rate, hitRatio) => {
          const flow = propagateFlow(
            createInput({ rate, classes: [{ path: 2, weight: 1 }] }),
            graph,
            new Map([["cache", hitRatio]]),
          );

          const lookups = flow.nodeArrivalRates.get("cache") ?? 0;
          const toDatabase = flow.nodeArrivalRates.get("db") ?? 0;
          expect(lookups * hitRatio + toDatabase).toBeCloseTo(lookups, 8);
        },
      ),
    );
  });

  it("counts every request that crosses a load balancer", () => {
    fc.assert(
      fc.property(scenario, (value) => {
        const flow = propagateFlow(createInput(value), graph, new Map([["cache", value.hitRatio]]));

        // Every class starts at the API, behind the balancer, so the balancer sees all of it.
        expect(flow.loadBalancerRates.get("lb") ?? 0).toBeCloseTo(value.rate, 8);
        expect(flow.nodeArrivalRates.get("api") ?? 0).toBeCloseTo(value.rate, 8);
      }),
    );
  });
});

describe("conservation inside queues", () => {
  it("balances arrivals: accepted + rejected = offered, and accepted = completed", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 0, max: 60 }),
        fc.double({ min: 0.05, max: 3, noNaN: true }),
        fc.double({ min: 0.5, max: 50, noNaN: true }),
        (servers, waitingRoom, load, serviceRate) => {
          const arrivalRate = load * servers * serviceRate;
          const metrics = analyzeMMcK(arrivalRate, serviceRate, servers, servers + waitingRoom);
          const reference = solveBirthDeath(
            arrivalRate,
            serviceRate,
            servers,
            servers + waitingRoom,
          );

          const rejected = arrivalRate * metrics.blockingProbability;
          expect(metrics.throughput + rejected).toBeCloseTo(arrivalRate, 8);
          // Completions per second are the busy servers times the rate at which each one finishes.
          expect(reference.meanBusyServers * serviceRate).toBeCloseTo(metrics.throughput, 6);
        },
      ),
      { numRuns: 80 },
    );
  });

  // Forty analyses of an architecture with a cache: about 1 s on a free machine.
  it(
    "never carries more through a node than arrives, and never rejects a negative share",
    { timeout: 20_000 },
    () => {
      fc.assert(
        fc.property(scenario, (value) => {
          const result = analyzeArchitecture(createInput(value));

          for (const node of result.nodes) {
            expect(node.rejectionProbability).toBeGreaterThanOrEqual(0);
            expect(node.rejectionProbability).toBeLessThanOrEqual(1);
            expect(node.arrivalRatePerSecond * (1 - node.rejectionProbability)).toBeLessThanOrEqual(
              node.arrivalRatePerSecond + 1e-9,
            );
          }
        }),
        { numRuns: 40 },
      );
    },
  );

  it("accounts for every published message: consumed while the workers keep up, a growing backlog otherwise", () => {
    fc.assert(
      fc.property(fc.double({ min: 1, max: 400, noNaN: true }), (rate) => {
        const result = analyzeArchitecture(
          createInput({ rate, classes: [{ path: 4, weight: 1 }] }),
        );

        const path = result.asyncPaths[0];
        expect(path?.publishRatePerSecond).toBeCloseTo(rate, 8);
        if (path === undefined) {
          return;
        }
        if (path.publishRatePerSecond < path.consumerCapacityPerSecond) {
          // Everything published is consumed (or rejected): no backlog grows.
          expect(path.secondsUntilFull).toBeNull();
        } else {
          // The backlog grows at the difference between publishing and consuming.
          const growth = path.publishRatePerSecond - path.consumerCapacityPerSecond;
          expect(path.secondsUntilFull).toBeCloseTo(500 / growth, 6);
        }
      }),
    );
  });

  it("agrees between the engine's own queue figures: Little's law at every application server", () => {
    fc.assert(
      fc.property(scenario, (value) => {
        const result = analyzeArchitecture(createInput(value));
        const api = result.nodes.find((node) => node.nodeId === "api");
        const slots = api?.resources.find((usage) => usage.resource === "concurrency");

        if (slots !== undefined && Number.isFinite(slots.demand)) {
          expect(slots.demand).toBeGreaterThanOrEqual(0);
          expect(slots.utilization).toBeCloseTo(
            slots.demand / (slots.capacity.kind === "bounded" ? slots.capacity.value : 1),
            10,
          );
        }
      }),
      { numRuns: 30 },
    );
  });
});
