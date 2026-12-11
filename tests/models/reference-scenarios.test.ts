import { analyzeArchitecture, calculateReplicaShares } from "@scalelab/analytical-engine";
import { runDiscreteEventSimulation, type FailureSpec } from "@scalelab/des-engine";
import { GraphIndex, buildCallTree, type SimulationInput } from "@scalelab/simulation-core";
import { describe, expect, it } from "vitest";

/**
 * The reference scenarios for the MVP components, run on both engines wherever both can speak to
 * them. Failures and recovery only exist in the discrete-event engine (the analytical one is a
 * steady-state model), so those scenarios are checked there and, where it makes sense, against
 * what the analytical engine says about the capacity that is left. No expected number is made up:
 * each is either a consequence of the scenario or a figure the other engine computes.
 */
const base = { name: "N", hostId: null, resourceLimits: {} } as const;
const link = (id: string, sourceNodeId: string, targetNodeId: string) => ({
  id,
  sourceNodeId,
  targetNodeId,
  connection: {
    protocol: "http",
    latencyMs: 0,
    timeoutMs: null,
    maxRetries: 0,
    retryBackoff: "none",
    retryBackoffBaseMs: 0,
    retryJitterRatio: 0,
    propagateDeadline: false,
  } as const,
});
const step = (nodeId: string, cpuTimeMs: number) => ({
  nodeId: nodeId as never,
  cpuTimeMs,
  diskIops: 0,
  connectionHoldTimeMs: 0,
});

interface ServerOptions {
  readonly ratePerSecond?: number;
  readonly cpuTimeMs?: number;
  readonly cores?: number;
  readonly replicas?: number;
  readonly slots?: number;
  readonly queue?: number;
  readonly clientTimeoutMs?: number;
  readonly durationMs?: number;
  readonly seed?: number;
  readonly balanced?: boolean;
  readonly hosted?: boolean;
  readonly arrivalModel?: "poisson" | "deterministic";
}

/** A client, an optional balancer, an application server (optionally on a host). */
function server(options: ServerOptions = {}): SimulationInput {
  const balanced = options.balanced === true;
  const hosted = options.hosted === true;
  return {
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      ...(hosted
        ? [
            {
              ...base,
              id: "host",
              kind: "physical-server" as const,
              cpuCores: 16,
              memoryBytes: 1e12,
              diskCapacityBytes: 1e12,
              diskIops: 1e6,
              networkBandwidthBitsPerSecond: 1e12,
            },
          ]
        : []),
      ...(balanced
        ? [{ ...base, id: "lb", kind: "load-balancer" as const, strategy: "round-robin" as const }]
        : []),
      {
        ...base,
        id: "api",
        hostId: hosted ? "host" : null,
        kind: "application-server",
        replicas: options.replicas ?? 1,
        coresPerReplica: options.cores ?? 1,
        maxConcurrencyPerReplica: options.slots ?? 10_000,
        maxQueueLengthPerReplica: options.queue ?? 10_000,
      },
    ],
    edges: balanced
      ? [link("e1", "client", "lb"), link("e2", "lb", "api")]
      : [link("e1", "client", "api")],
    requestClasses: [
      {
        id: "web" as never,
        name: "web",
        clientTimeoutMs: options.clientTimeoutMs ?? 3_600_000,
        steps: [step("api", options.cpuTimeMs ?? 10)],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: options.ratePerSecond ?? 50 },
      durationMs: options.durationMs ?? 60_000,
      classMix: [{ requestClassId: "web" as never, weight: 1 }],
      arrivalModel: options.arrivalModel ?? "poisson",
    },
    seed: options.seed ?? 1,
  };
}

/** The same server behind a cache and a database, for the cache scenarios. */
function cacheAside(itemCapacity: number | null, seed = 1): SimulationInput {
  const noCache = itemCapacity === null;
  return {
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      {
        ...base,
        id: "api",
        kind: "application-server",
        replicas: 1,
        coresPerReplica: 8,
        maxConcurrencyPerReplica: 10_000,
        maxQueueLengthPerReplica: 10_000,
      },
      ...(noCache
        ? []
        : [
            {
              ...base,
              id: "cache",
              kind: "cache" as const,
              keyspaceSize: 1000,
              zipfExponent: 1,
              itemSizeBytes: 1000,
              memoryBytes: itemCapacity * 1000,
              ttlMs: null,
            },
          ]),
      {
        ...base,
        id: "db",
        kind: "sql-database",
        maxConnections: 1000,
        cpuCores: 8,
        diskIops: 100_000,
        storageBytes: 1e12,
      },
    ],
    edges: [
      link("e1", "client", "api"),
      ...(noCache ? [] : [link("e2", "api", "cache")]),
      link("e3", "api", "db"),
    ],
    requestClasses: [
      {
        id: "read" as never,
        name: "read",
        clientTimeoutMs: 3_600_000,
        steps: [step("api", 1), ...(noCache ? [] : [step("cache", 0.1)]), step("db", 5)],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: 200 },
      durationMs: 60_000,
      classMix: [{ requestClassId: "read" as never, weight: 1 }],
      arrivalModel: "poisson",
    },
    seed,
  };
}

const utilizationOf = (
  nodes: readonly {
    nodeId: string;
    resources: readonly { resource: string; utilization: number }[];
  }[],
  nodeId: string,
  resource: string,
) =>
  nodes
    .find((node) => node.nodeId === nodeId)
    ?.resources.find((usage) => usage.resource === resource)?.utilization;

describe("server with no load", () => {
  it("is idle in both engines", () => {
    const input = server({ ratePerSecond: 0 });

    const analytic = analyzeArchitecture(input);
    const simulated = runDiscreteEventSimulation(input);

    expect(analytic.nodes.find((node) => node.nodeId === "api")?.status).toBe("idle");
    expect(analytic.bottleneck).toBeNull();
    expect(simulated.nodes.find((node) => node.nodeId === "api")?.status).toBe("idle");
    expect(simulated.classes[0]?.arrived).toBe(0);
  });
});

describe("stable server", () => {
  it("has the same utilization and, to within noise, the same latency in both engines", () => {
    const input = server({ ratePerSecond: 50, cpuTimeMs: 10, cores: 1, durationMs: 300_000 });

    const analytic = analyzeArchitecture(input);
    const simulated = runDiscreteEventSimulation(input);

    expect(utilizationOf(simulated.nodes, "api", "cpu") ?? 0).toBeCloseTo(
      utilizationOf(analytic.nodes, "api", "cpu") ?? 1,
      1,
    );
    // M/M/1 at half load: latency twice the service time (20 ms). One run: 10% leaves room for noise.
    expect(
      Math.abs(
        (simulated.classes[0]?.meanLatencyMs ?? 0) - (analytic.classes[0]?.meanLatencyMs ?? 0),
      ),
    ).toBeLessThan(2);
    expect(simulated.classes[0]?.rejected).toBe(0);
  });
});

describe("overloaded server", () => {
  // 150 requests per second of 10 ms on one core: demand is 150% of the capacity.
  const input = server({
    ratePerSecond: 150,
    cpuTimeMs: 10,
    cores: 1,
    slots: 4,
    queue: 4,
    durationMs: 120_000,
  });

  it("is a saturated bottleneck in both engines", () => {
    const analytic = analyzeArchitecture(input);
    const simulated = runDiscreteEventSimulation(input);

    expect(analytic.bottleneck?.nodeId).toBe("api");
    expect(simulated.bottleneck?.nodeId).toBe("api");
    expect(utilizationOf(analytic.nodes, "api", "cpu")).toBeGreaterThan(1);
    expect(utilizationOf(simulated.nodes, "api", "cpu")).toBeGreaterThan(0.95);
  });

  it("sheds load through its bounded queue, at least the share that exceeds the capacity", () => {
    const simulated = runDiscreteEventSimulation(input);
    const metrics = simulated.classes[0];
    const shed = (metrics?.rejected ?? 0) / (metrics?.arrived ?? 1);

    // What the server cannot do at all (1 - 1/1.5) has to be turned away.
    expect(shed).toBeGreaterThan(1 - 1 / 1.5 - 0.02);
    expect((metrics?.completed ?? 0) + (metrics?.rejected ?? 0)).toBe(metrics?.arrived);
  });
});

describe("cache", () => {
  it("answers every lookup when it holds the whole keyspace (ideal cache)", () => {
    const input = cacheAside(1000);

    const analytic = analyzeArchitecture(input);
    const simulated = runDiscreteEventSimulation(input, { cacheStart: "warm" });
    const cache = simulated.nodes.find((node) => node.nodeId === "cache");

    expect(analytic.caches[0]?.hitRatio).toBeCloseTo(1, 6);
    expect((cache?.cacheHits ?? 0) / (cache?.cacheLookups ?? 1)).toBeGreaterThan(0.999);
    expect(simulated.nodes.find((node) => node.nodeId === "db")?.arrivals).toBeLessThan(
      0.001 * (cache?.cacheLookups ?? 0),
    );
  });

  it("sends every request to the database when there is no cache (disabled cache)", () => {
    const input = cacheAside(null);

    const analytic = analyzeArchitecture(input);
    const simulated = runDiscreteEventSimulation(input);

    expect(analytic.nodes.find((node) => node.nodeId === "db")?.arrivalRatePerSecond).toBeCloseTo(
      200,
      6,
    );
    expect(simulated.nodes.find((node) => node.nodeId === "db")?.arrivals).toBe(
      simulated.classes[0]?.arrived,
    );
  });
});

describe("balanced replicas", () => {
  const input = server({
    ratePerSecond: 100,
    replicas: 4,
    balanced: true,
    arrivalModel: "deterministic",
  });

  it("gives every replica the same share in both engines", () => {
    const simulated = runDiscreteEventSimulation(input);
    const arrivals =
      simulated.nodes.find((node) => node.nodeId === "api")?.replicas.map((r) => r.arrivals) ?? [];
    const steps = input.requestClasses[0]?.steps ?? [];
    const apiNode = input.nodes.find((node) => node.id === "api");
    const shares =
      apiNode === undefined
        ? null
        : calculateReplicaShares(apiNode, input, [
            { steps, tree: buildCallTree(steps, new GraphIndex(input), ["client"]) },
          ]);

    expect(arrivals).toHaveLength(4);
    expect(Math.max(...arrivals) - Math.min(...arrivals)).toBeLessThanOrEqual(1);
    expect(shares).toEqual([0.25, 0.25, 0.25, 0.25]);
  });
});

describe("instance failure", () => {
  const input = server({
    ratePerSecond: 200,
    cpuTimeMs: 5,
    replicas: 4,
    balanced: true,
    arrivalModel: "deterministic",
    durationMs: 20_000,
  });
  const failure: FailureSpec = { nodeId: "api", replicaIndex: 1, atMs: 5000, durationMs: 5000 };

  it("costs only what the balancer sends before it notices, when health checks are on", () => {
    const simulated = runDiscreteEventSimulation(input, {
      failures: [failure],
      healthCheck: { detectionMs: 500, recoveryMs: 500 },
    });
    const lost = simulated.classes[0]?.failed ?? 0;

    // A quarter of 200 per second, for the 500 ms before the replica is taken out of rotation.
    expect(lost).toBeGreaterThan(15);
    expect(lost).toBeLessThan(35);
    expect(simulated.classes[0]?.completed).toBe((simulated.classes[0]?.arrived ?? 0) - lost);
  });

  it("leaves the other replicas with the load, which the analytical engine sees as higher use", () => {
    const withAll = analyzeArchitecture(input);
    const withThree = analyzeArchitecture(
      server({
        ratePerSecond: 200,
        cpuTimeMs: 5,
        replicas: 3,
        balanced: true,
        arrivalModel: "deterministic",
        durationMs: 20_000,
      }),
    );

    const ratio =
      (utilizationOf(withThree.nodes, "api", "cpu") ?? 0) /
      (utilizationOf(withAll.nodes, "api", "cpu") ?? 1);
    expect(ratio).toBeCloseTo(4 / 3, 6);
  });
});

describe("bounded queue", () => {
  it("rejects what does not fit, as the formulas for a finite queue say", () => {
    const input = server({
      ratePerSecond: 240,
      cpuTimeMs: 10,
      cores: 64,
      slots: 2,
      queue: 2,
      durationMs: 200_000,
    });

    const analytic = analyzeArchitecture(input);
    const simulated = runDiscreteEventSimulation(input);
    const shed = (simulated.classes[0]?.rejected ?? 0) / (simulated.classes[0]?.arrived ?? 1);

    expect(
      Math.abs(
        shed - (analytic.nodes.find((node) => node.nodeId === "api")?.rejectionProbability ?? 0),
      ),
    ).toBeLessThan(0.01);
  });
});

describe("unavailable host", () => {
  it("makes everything nested in it fail while it is down, and recovers", () => {
    const input = server({
      ratePerSecond: 100,
      cpuTimeMs: 5,
      hosted: true,
      arrivalModel: "deterministic",
      durationMs: 10_000,
    });

    const simulated = runDiscreteEventSimulation(input, {
      failures: [{ nodeId: "host", atMs: 2000, durationMs: 2000 }],
    });
    const metrics = simulated.classes[0];

    // 100 requests per second for the 2 seconds it is down.
    expect(metrics?.failed).toBeGreaterThan(190);
    expect(metrics?.failed).toBeLessThan(210);
    expect(simulated.nodes.find((node) => node.nodeId === "api")?.downtimeMs).toBeCloseTo(2000, 6);
    expect(metrics?.completed).toBe((metrics?.arrived ?? 0) - (metrics?.failed ?? 0));
  });
});

describe("client timeout", () => {
  it("is exceeded in both engines when the latency is above it, and only then", () => {
    const slow = server({
      ratePerSecond: 80,
      cpuTimeMs: 10,
      clientTimeoutMs: 30,
      durationMs: 60_000,
    });
    const fast = server({
      ratePerSecond: 20,
      cpuTimeMs: 10,
      clientTimeoutMs: 5000,
      durationMs: 60_000,
    });

    // Latency 10 ms of CPU against a 30 ms limit is fine; at 80% load it averages 50 ms.
    expect(analyzeArchitecture(slow).classes[0]?.exceedsClientTimeout).toBe(true);
    expect(runDiscreteEventSimulation(slow).classes[0]?.timedOut).toBeGreaterThan(0);
    expect(analyzeArchitecture(fast).classes[0]?.exceedsClientTimeout).toBe(false);
    expect(runDiscreteEventSimulation(fast).classes[0]?.timedOut).toBe(0);
  });
});

describe("reproducibility", () => {
  it("gives the same result for the same seed in both engines, and another for another seed", () => {
    const input = server({ ratePerSecond: 80, replicas: 2, balanced: true });

    expect(runDiscreteEventSimulation(input)).toEqual(runDiscreteEventSimulation(input));
    expect(analyzeArchitecture(input)).toEqual(analyzeArchitecture(input));
    expect(runDiscreteEventSimulation({ ...input, seed: 2 }).classes).not.toEqual(
      runDiscreteEventSimulation(input).classes,
    );
  });
});
