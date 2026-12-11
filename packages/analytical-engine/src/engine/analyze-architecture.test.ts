import { ValidationError, type SimulationInput } from "@scalelab/simulation-core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { analyzeCpuStation } from "../queueing";
import {
  ANALYTICAL_ENGINE_INFO,
  analyzeArchitecture,
  createAnalyticalEngine,
} from "./analyze-architecture";

const base = { name: "N", resourceLimits: {} } as const;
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
const edge = (source: string, target: string, latencyMs = 1) => ({
  id: `${source}-${target}`,
  sourceNodeId: source,
  targetNodeId: target,
  connection: { ...connection, latencyMs },
});

type Node = SimulationInput["nodes"][number];
const client: Node = { ...base, id: "client", hostId: null, kind: "traffic-generator" };
const lb: Node = {
  ...base,
  id: "lb",
  hostId: null,
  kind: "load-balancer",
  strategy: "round-robin",
};
const api = (overrides: Partial<Extract<Node, { kind: "application-server" }>> = {}): Node => ({
  ...base,
  id: "api",
  hostId: null,
  kind: "application-server",
  replicas: 2,
  coresPerReplica: 2,
  maxConcurrencyPerReplica: 50,
  maxQueueLengthPerReplica: 20,
  ...overrides,
});
const db = (overrides: Partial<Extract<Node, { kind: "sql-database" }>> = {}): Node => ({
  ...base,
  id: "db",
  hostId: null,
  kind: "sql-database",
  maxConnections: 100,
  cpuCores: 4,
  diskIops: 3000,
  storageBytes: 1e12,
  ...overrides,
});
const cache: Node = {
  ...base,
  id: "cache",
  hostId: null,
  kind: "cache",
  keyspaceSize: 10_000,
  zipfExponent: 1,
  itemSizeBytes: 1000,
  memoryBytes: 1_000_000,
  ttlMs: null,
};

interface StepSpec {
  nodeId: string;
  cpuTimeMs: number;
  diskIops?: number;
  holdMs?: number;
  queryType?: "point-read" | "range-read" | "write";
}

function createInput(options: {
  nodes: Node[];
  edges: ReturnType<typeof edge>[];
  steps: StepSpec[];
  rate?: number;
  timeoutMs?: number;
}): SimulationInput {
  return {
    nodes: options.nodes,
    edges: options.edges,
    requestClasses: [
      {
        id: "read" as never,
        name: "Read",
        clientTimeoutMs: options.timeoutMs ?? 1000,
        steps: options.steps.map((step) => ({
          nodeId: step.nodeId as never,
          cpuTimeMs: step.cpuTimeMs,
          diskIops: step.diskIops ?? 0,
          connectionHoldTimeMs: step.holdMs ?? 0,
          ...(step.queryType === undefined ? {} : { queryType: step.queryType }),
        })),
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: options.rate ?? 200 },
      durationMs: 60_000,
      classMix: [{ requestClassId: "read" as never, weight: 1 }],
      arrivalModel: "poisson",
    },
    seed: 1,
  };
}

const standard = (rate = 200, apiOverrides = {}, dbOverrides = {}) =>
  createInput({
    nodes: [client, lb, api(apiOverrides), db(dbOverrides)],
    edges: [edge("client", "lb", 2), edge("lb", "api", 3), edge("api", "db", 4)],
    steps: [
      { nodeId: "api", cpuTimeMs: 5 },
      { nodeId: "db", cpuTimeMs: 2, diskIops: 0.5, holdMs: 4, queryType: "point-read" },
    ],
    rate,
  });

const metricsOf = (result: ReturnType<typeof analyzeArchitecture>, nodeId: string) =>
  result.nodes.find((node) => node.nodeId === nodeId);
const usageOf = (
  result: ReturnType<typeof analyzeArchitecture>,
  nodeId: string,
  resource: string,
) => metricsOf(result, nodeId)?.resources.find((entry) => entry.resource === resource);

describe("analyzeArchitecture", () => {
  it("records which engine and which model versions produced the result", () => {
    const result = analyzeArchitecture(standard());

    expect(result.engine).toEqual(ANALYTICAL_ENGINE_INFO);
    expect(result.engine.version).toBe("1.1.0");
    expect(Object.keys(result.engine.modelVersions).sort()).toEqual([
      "asyncPath",
      "cache",
      "database",
      "flow",
      "hostContention",
      "loadBalancing",
      "queueing",
    ]);
    expect(result.kind).toBe("analytical");
  });

  it("measures each resource against its explicit capacity", () => {
    const result = analyzeArchitecture(standard());

    // 200 requests per second of 5 ms on 2 x 2 cores.
    expect(usageOf(result, "api", "cpu")?.utilization).toBeCloseTo(0.25, 12);
    expect(usageOf(result, "db", "connections")?.demand).toBeCloseTo(0.8, 12);
    expect(usageOf(result, "db", "disk-iops")?.demand).toBeCloseTo(100, 12);
    expect(metricsOf(result, "lb")?.arrivalRatePerSecond).toBe(200);
  });

  it("makes a caller keep its slot while it waits for the database (Little's law)", () => {
    const result = analyzeArchitecture(standard());

    // Hold = api time + call latency + db time, for 200 requests per second.
    // The two replicas behind the balancer are two stations of 2 cores, each with half the rate.
    const apiCpuWait = analyzeCpuStation(100, 5, 2).meanWaitSeconds * 1000;
    const dbCpuWait = analyzeCpuStation(200, 2, 4).meanWaitSeconds * 1000;
    const expectedHold = 5 + apiCpuWait + 4 + (Math.max(2, 4) + dbCpuWait);
    expect(usageOf(result, "api", "concurrency")?.demand).toBeCloseTo(
      (200 * expectedHold) / 1000,
      6,
    );
    // The same requests use far more slots than cores' worth of work.
    expect(usageOf(result, "api", "concurrency")?.demand).toBeGreaterThan(
      usageOf(result, "api", "cpu")?.demand ?? 0,
    );
  });

  it("computes the latency of a request along its path", () => {
    const result = analyzeArchitecture(standard());

    // The two replicas behind the balancer are two stations of 2 cores, each with half the rate.
    const apiCpuWait = analyzeCpuStation(100, 5, 2).meanWaitSeconds * 1000;
    const dbCpuWait = analyzeCpuStation(200, 2, 4).meanWaitSeconds * 1000;
    // client -> lb -> api (2 + 3), api time, api -> db (4), db time.
    const expected = 5 + (5 + apiCpuWait) + 4 + (4 + dbCpuWait);
    expect(result.classes[0]?.meanLatencyMs).toBeCloseTo(expected - 5 + 5, 6);
    expect(result.classes[0]?.exceedsClientTimeout).toBe(false);
  });

  it("finds the resource that limits the architecture and how much room is left", () => {
    const result = analyzeArchitecture(standard(200, {}, { cpuCores: 1 }));

    // The database CPU: 200 * 2 ms = 0.4 cores of 1; the next one is far lower.
    expect(result.bottleneck).toMatchObject({ nodeId: "db", resource: "cpu" });
    expect(result.bottleneck?.utilization).toBeCloseTo(0.4, 10);
    expect(result.headroom.factor).toBeCloseTo(2.5, 10);
    expect(result.headroom.maxSustainableRatePerSecond).toBeCloseTo(500, 8);
  });

  it("reports saturation and infinite waiting when a resource is overloaded", () => {
    const result = analyzeArchitecture(standard(2000, {}, { cpuCores: 1 }));

    expect(metricsOf(result, "db")?.status).toBe("saturated");
    expect(result.bottleneck).toMatchObject({ nodeId: "db", resource: "cpu" });
    expect(result.classes[0]?.meanLatencyMs).toBe(Number.POSITIVE_INFINITY);
    expect(result.classes[0]?.exceedsClientTimeout).toBe(true);
  });

  it("scales every utilization in proportion to the load", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 20, max: 400, noNaN: true }),
        fc.double({ min: 1.1, max: 3, noNaN: true }),
        (rate, factor) => {
          const low = analyzeArchitecture(standard(rate));
          const high = analyzeArchitecture(standard(rate * factor));

          for (const resource of ["cpu", "connections", "disk-iops"] as const) {
            const nodeId = resource === "cpu" ? "api" : "db";
            const before = usageOf(low, nodeId, resource)?.utilization ?? 0;
            const after = usageOf(high, nodeId, resource)?.utilization ?? 0;
            expect(after).toBeCloseTo(before * factor, 8);
          }
        },
      ),
      { numRuns: 30 },
    );
  });

  it("increases latency as the load increases", () => {
    const latencies = [50, 200, 600, 1100].map(
      (rate) =>
        analyzeArchitecture(standard(rate, {}, { cpuCores: 1.5 })).classes[0]?.meanLatencyMs ?? 0,
    );

    expect(latencies).toEqual([...latencies].sort((a, b) => a - b));
    expect(latencies[3]).toBeGreaterThan(latencies[0] ?? 0);
  });

  it("rejects requests once the slots and the waiting room of an application server are full", () => {
    const tight = analyzeArchitecture(
      standard(1500, {
        replicas: 1,
        maxConcurrencyPerReplica: 5,
        maxQueueLengthPerReplica: 5,
        coresPerReplica: 8,
      }),
    );

    expect(metricsOf(tight, "api")?.rejectionProbability).toBeGreaterThan(0.1);
    expect(usageOf(tight, "api", "concurrency")?.status).toBe("saturated");
  });

  it("does not reject anything with plenty of slots", () => {
    expect(metricsOf(analyzeArchitecture(standard()), "api")?.rejectionProbability).toBeLessThan(
      1e-9,
    );
  });

  it("lowers the database load by the hit ratio of a cache in front of it", () => {
    const withCache = analyzeArchitecture(
      createInput({
        nodes: [client, api(), cache, db()],
        edges: [edge("client", "api"), edge("api", "cache"), edge("api", "db")],
        steps: [
          { nodeId: "api", cpuTimeMs: 5 },
          { nodeId: "cache", cpuTimeMs: 0.1 },
          { nodeId: "db", cpuTimeMs: 2, holdMs: 4 },
        ],
      }),
    );

    const hitRatio = withCache.caches[0]?.hitRatio ?? 0;
    expect(hitRatio).toBeGreaterThan(0.2);
    expect(metricsOf(withCache, "db")?.arrivalRatePerSecond).toBeCloseTo(200 * (1 - hitRatio), 8);
    expect(withCache.isConverged).toBe(true);
  });

  it("slows nodes down when their shared server is oversubscribed", () => {
    const server: Node = {
      ...base,
      id: "server",
      hostId: null,
      kind: "physical-server",
      cpuCores: 1,
      memoryBytes: 1e10,
      diskCapacityBytes: 1e12,
      diskIops: 3000,
      networkBandwidthBitsPerSecond: 1e9,
    };
    const input = createInput({
      nodes: [client, server, api({ hostId: "server", replicas: 1, coresPerReplica: 4 })],
      edges: [edge("client", "api")],
      steps: [{ nodeId: "api", cpuTimeMs: 10 }],
      rate: 200,
    });

    const result = analyzeArchitecture(input);

    // 200 per second * 10 ms = 2 cores on a 1 core server.
    expect(result.hosts[0]?.slowdown).toBeCloseTo(2, 10);
    expect(metricsOf(result, "api")?.hostSlowdown).toBeCloseTo(2, 10);
    expect(metricsOf(result, "api")?.status).toBe("saturated");
    expect(metricsOf(result, "server")?.status).toBe("saturated");
  });

  it("ends a request when it publishes to a queue and reports the job on its own", () => {
    const queue: Node = {
      ...base,
      id: "queue",
      hostId: null,
      kind: "message-queue",
      maxMessages: 1000,
      retentionMs: 60_000,
    };
    const worker: Node = {
      ...base,
      id: "worker",
      hostId: null,
      kind: "worker",
      replicas: 1,
      coresPerReplica: 1,
      concurrencyPerReplica: 4,
    };
    const result = analyzeArchitecture(
      createInput({
        nodes: [client, api(), queue, worker, db()],
        edges: [
          edge("client", "api"),
          edge("api", "queue"),
          edge("queue", "worker"),
          edge("worker", "db"),
        ],
        steps: [
          { nodeId: "api", cpuTimeMs: 5 },
          { nodeId: "queue", cpuTimeMs: 0.5 },
          { nodeId: "worker", cpuTimeMs: 20 },
          { nodeId: "db", cpuTimeMs: 2, holdMs: 400 },
        ],
        rate: 5,
      }),
    );

    const path = result.asyncPaths[0];
    expect(path).toMatchObject({ queueNodeId: "queue", workerNodeId: "worker" });
    // The job holds a worker slot for its own 20 ms plus the 400 ms of the database call.
    expect(path?.jobLatencyMs).toBeGreaterThan(400);
    // The request only waits for the publish, so its latency does not include the job.
    expect(result.classes[0]?.meanLatencyMs).toBeLessThan(30);
    expect(metricsOf(result, "queue")?.arrivalRatePerSecond).toBe(5);
    expect(metricsOf(result, "worker")?.arrivalRatePerSecond).toBe(5);
  });

  it("shows a queue that workers cannot drain as saturated", () => {
    const queue: Node = {
      ...base,
      id: "queue",
      hostId: null,
      kind: "message-queue",
      maxMessages: 1000,
      retentionMs: 60_000,
    };
    const worker: Node = {
      ...base,
      id: "worker",
      hostId: null,
      kind: "worker",
      replicas: 1,
      coresPerReplica: 1,
      concurrencyPerReplica: 2,
    };
    const result = analyzeArchitecture(
      createInput({
        nodes: [client, api(), queue, worker],
        edges: [edge("client", "api"), edge("api", "queue"), edge("queue", "worker")],
        steps: [
          { nodeId: "api", cpuTimeMs: 1 },
          { nodeId: "queue", cpuTimeMs: 0.1 },
          { nodeId: "worker", cpuTimeMs: 100 },
        ],
        rate: 100,
      }),
    );

    expect(result.asyncPaths[0]?.status).toBe("saturated");
    expect(result.asyncPaths[0]?.secondsUntilFull).not.toBeNull();
    expect(metricsOf(result, "queue")?.status).not.toBe("idle");
  });

  it("leaves components that no request class uses idle", () => {
    const result = analyzeArchitecture({
      ...standard(),
      nodes: [...standard().nodes, { ...cache, id: "spare" }],
    });

    expect(metricsOf(result, "spare")).toMatchObject({ arrivalRatePerSecond: 0, status: "idle" });
  });

  it("gives the same result for the same input", () => {
    expect(analyzeArchitecture(standard())).toEqual(analyzeArchitecture(standard()));
  });

  it("does not mutate its input", () => {
    const input = standard();
    const snapshot = JSON.stringify(input);

    analyzeArchitecture(input);

    expect(JSON.stringify(input)).toBe(snapshot);
  });

  it("refuses an input whose references do not hold together", () => {
    const broken = createInput({
      nodes: [client, api()],
      edges: [edge("client", "api")],
      steps: [{ nodeId: "ghost", cpuTimeMs: 1 }],
    });

    expect(() => analyzeArchitecture(broken)).toThrow(ValidationError);
  });

  it("is available through the common engine contract", () => {
    const engine = createAnalyticalEngine();

    expect(engine.info).toBe(ANALYTICAL_ENGINE_INFO);
    expect(engine.run(standard()).kind).toBe("analytical");
  });

  it("uses the peak of the workload as the operating rate", () => {
    const input = standard();
    const spiky: SimulationInput = {
      ...input,
      workload: {
        ...input.workload,
        profile: {
          kind: "spike",
          baseRequestsPerSecond: 50,
          peakRequestsPerSecond: 400,
          spikeStartMs: 10_000,
          spikeDurationMs: 5000,
        },
      },
    };

    expect(analyzeArchitecture(spiky).operatingRatePerSecond).toBe(400);
  });
});
