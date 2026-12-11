import type { SimulationInput } from "@scalelab/simulation-core";

/** Knobs of the small architectures the tests build. Everything has a sensible default. */
export interface ChainOptions {
  /** Application servers in the chain: the client calls the first, which calls the second... */
  readonly steps?: number;
  readonly ratePerSecond?: number;
  /** A workload profile of its own, instead of a constant rate. */
  readonly profile?: SimulationInput["workload"]["profile"];
  readonly cpuTimeMs?: number;
  readonly cores?: number;
  readonly maxConcurrency?: number;
  readonly maxQueue?: number;
  /** Slots and queue of every server after the first; they default to those of the first. */
  readonly downstreamMaxConcurrency?: number;
  readonly downstreamMaxQueue?: number;
  readonly durationMs?: number;
  readonly seed?: number;
  readonly arrivalModel?: "poisson" | "deterministic";
  readonly clientTimeoutMs?: number;
  readonly latencyMs?: number;
  /** Which edges carry the client's deadline downstream: none (default), all, or all but the first. */
  readonly propagateDeadline?: "none" | "all" | "downstream";
  /** Timeout and retry policy of every edge, or only of the first one (the client's). */
  readonly policyEdges?: "all" | "first";
  readonly edgeTimeoutMs?: number;
  readonly maxRetries?: number;
  readonly retryBackoff?: "none" | "fixed" | "exponential";
  readonly retryBackoffBaseMs?: number;
  readonly retryJitterRatio?: number;
  /** Nests every server in one physical server with this many cores. */
  readonly hostCores?: number;
  /** Replicas of every server, and the strategy of the load balancer in front of the first. */
  readonly replicas?: number;
  readonly lbStrategy?: "round-robin" | "least-connections" | "weighted";
  /** Weights of the replicas on the connection from the balancer to the first server. */
  readonly replicaWeights?: readonly number[];
  /** Health check of the load balancer, as the project stores it. */
  readonly lbHealthCheck?: { readonly detectionMs: number; readonly recoveryMs: number };
  /** Puts a load balancer between the client and the first server. */
  readonly withLoadBalancer?: boolean;
}

const connection = (options: ChainOptions, propagateDeadline: boolean, withPolicy: boolean) =>
  ({
    protocol: "http",
    latencyMs: options.latencyMs ?? 0,
    timeoutMs: withPolicy ? (options.edgeTimeoutMs ?? null) : null,
    maxRetries: withPolicy ? (options.maxRetries ?? 0) : 0,
    retryBackoff: options.retryBackoff ?? "none",
    retryBackoffBaseMs: options.retryBackoffBaseMs ?? 0,
    retryJitterRatio: options.retryJitterRatio ?? 0,
    propagateDeadline,
  }) as const;

/**
 * A client that calls a chain of identical application servers, each calling the next. With one
 * step and `maxConcurrency` equal to `cores` it is an M/M/c queue in front of one server.
 */
export function chainInput(options: ChainOptions = {}): SimulationInput {
  const steps = options.steps ?? 1;
  const names = Array.from({ length: steps }, (_, index) => `api-${String(index)}`);
  const base = { name: "N", hostId: null, resourceLimits: {} } as const;

  return {
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      ...(options.hostCores === undefined
        ? []
        : [
            {
              ...base,
              id: "host",
              kind: "physical-server" as const,
              cpuCores: options.hostCores,
              memoryBytes: 1e12,
              diskCapacityBytes: 1e12,
              diskIops: 1e6,
              networkBandwidthBitsPerSecond: 1e12,
            },
          ]),
      ...(options.withLoadBalancer === true
        ? [
            {
              ...base,
              id: "lb",
              kind: "load-balancer" as const,
              strategy: options.lbStrategy ?? ("round-robin" as const),
              ...(options.lbHealthCheck === undefined
                ? {}
                : { healthCheck: options.lbHealthCheck }),
            },
          ]
        : []),
      ...names.map((id, index) => ({
        ...base,
        id,
        hostId: options.hostCores === undefined ? null : "host",
        kind: "application-server" as const,
        replicas: options.replicas ?? 1,
        coresPerReplica: options.cores ?? 1,
        maxConcurrencyPerReplica:
          (index > 0 ? options.downstreamMaxConcurrency : undefined) ??
          options.maxConcurrency ??
          100,
        maxQueueLengthPerReplica:
          (index > 0 ? options.downstreamMaxQueue : undefined) ?? options.maxQueue ?? 100,
      })),
    ],
    edges: [
      ...(options.withLoadBalancer === true
        ? [
            {
              id: "edge-lb",
              sourceNodeId: "client",
              targetNodeId: "lb",
              connection: connection(options, options.propagateDeadline === "all", true),
            },
          ]
        : []),
      ...[options.withLoadBalancer === true ? "lb" : "client", ...names]
        .slice(0, steps)
        .map((source, index) => ({
          id: `edge-${String(index)}`,
          sourceNodeId: source,
          targetNodeId: names[index] ?? "",
          connection: {
            ...connection(
              options,
              options.propagateDeadline === "all" ||
                (options.propagateDeadline === "downstream" && index > 0),
              options.policyEdges !== "first" || (index === 0 && options.withLoadBalancer !== true),
            ),
            ...(index === 0 &&
            options.withLoadBalancer === true &&
            options.replicaWeights !== undefined
              ? { replicaWeights: options.replicaWeights }
              : {}),
          },
        })),
    ],
    requestClasses: [
      {
        id: "web" as never,
        name: "web",
        clientTimeoutMs: options.clientTimeoutMs ?? 60_000,
        steps: names.map((nodeId) => ({
          nodeId: nodeId as never,
          cpuTimeMs: options.cpuTimeMs ?? 10,
          diskIops: 0,
          connectionHoldTimeMs: 0,
        })),
      },
    ],
    workload: {
      profile: options.profile ?? {
        kind: "constant",
        requestsPerSecond: options.ratePerSecond ?? 50,
      },
      durationMs: options.durationMs ?? 10_000,
      classMix: [{ requestClassId: "web" as never, weight: 1 }],
      arrivalModel: options.arrivalModel ?? "poisson",
    },
    seed: options.seed ?? 1,
  };
}

export interface CacheAsideOptions {
  readonly ratePerSecond?: number;
  readonly durationMs?: number;
  readonly seed?: number;
  readonly keyspaceSize?: number;
  readonly zipfExponent?: number;
  /** Items the cache has room for. */
  readonly itemCapacity?: number;
  readonly ttlMs?: number | null;
  readonly dbCpuTimeMs?: number;
  readonly arrivalModel?: "poisson" | "deterministic";
}

/**
 * Cache-aside: a client calls an application server, which asks a cache and, only if the cache
 * does not have the item, a database. The path is api, cache, database.
 */
export function cacheAsideInput(options: CacheAsideOptions = {}): SimulationInput {
  const base = { name: "N", hostId: null, resourceLimits: {} } as const;
  const link = (id: string, sourceNodeId: string, targetNodeId: string) => ({
    id,
    sourceNodeId,
    targetNodeId,
    connection: connection({}, false, true),
  });
  const step = (nodeId: string, cpuTimeMs: number) => ({
    nodeId: nodeId as never,
    cpuTimeMs,
    diskIops: 0,
    connectionHoldTimeMs: 0,
  });
  return {
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      {
        ...base,
        id: "api",
        kind: "application-server",
        replicas: 1,
        coresPerReplica: 8,
        maxConcurrencyPerReplica: 1000,
        maxQueueLengthPerReplica: 1000,
      },
      {
        ...base,
        id: "cache",
        kind: "cache",
        keyspaceSize: options.keyspaceSize ?? 1000,
        zipfExponent: options.zipfExponent ?? 1,
        itemSizeBytes: 1000,
        memoryBytes: (options.itemCapacity ?? 100) * 1000,
        ttlMs: options.ttlMs ?? null,
      },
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
      link("e-api", "client", "api"),
      link("e-cache", "api", "cache"),
      link("e-db", "api", "db"),
    ],
    requestClasses: [
      {
        id: "read" as never,
        name: "read",
        clientTimeoutMs: 60_000,
        steps: [step("api", 1), step("cache", 0.1), step("db", options.dbCpuTimeMs ?? 5)],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: options.ratePerSecond ?? 500 },
      durationMs: options.durationMs ?? 60_000,
      classMix: [{ requestClassId: "read" as never, weight: 1 }],
      arrivalModel: options.arrivalModel ?? "poisson",
    },
    seed: options.seed ?? 1,
  };
}

export interface DatabaseOptions {
  readonly ratePerSecond?: number;
  readonly durationMs?: number;
  readonly seed?: number;
  readonly maxConnections?: number;
  readonly dbCores?: number;
  readonly dbIops?: number;
  /** What each request asks of the database. */
  readonly cpuTimeMs?: number;
  readonly holdMs?: number;
  readonly diskOperations?: number;
  readonly queryType?: "point-read" | "range-read" | "write";
  readonly arrivalModel?: "poisson" | "deterministic";
}

/** A client calls an application server, which runs one query on a database. */
export function databaseInput(options: DatabaseOptions = {}): SimulationInput {
  const base = { name: "N", hostId: null, resourceLimits: {} } as const;
  const link = (id: string, sourceNodeId: string, targetNodeId: string) => ({
    id,
    sourceNodeId,
    targetNodeId,
    connection: connection({}, false, true),
  });
  return {
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      {
        ...base,
        id: "api",
        kind: "application-server",
        replicas: 1,
        coresPerReplica: 16,
        maxConcurrencyPerReplica: 10_000,
        maxQueueLengthPerReplica: 10_000,
      },
      {
        ...base,
        id: "db",
        kind: "sql-database",
        maxConnections: options.maxConnections ?? 10,
        cpuCores: options.dbCores ?? 4,
        diskIops: options.dbIops ?? 1000,
        storageBytes: 1e12,
      },
    ],
    edges: [link("e-api", "client", "api"), link("e-db", "api", "db")],
    requestClasses: [
      {
        id: "query" as never,
        name: "query",
        clientTimeoutMs: 600_000,
        steps: [
          { nodeId: "api" as never, cpuTimeMs: 0, diskIops: 0, connectionHoldTimeMs: 0 },
          {
            nodeId: "db" as never,
            cpuTimeMs: options.cpuTimeMs ?? 1,
            diskIops: options.diskOperations ?? 0,
            connectionHoldTimeMs: options.holdMs ?? 10,
            queryType: options.queryType ?? "point-read",
          },
        ],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: options.ratePerSecond ?? 50 },
      durationMs: options.durationMs ?? 10_000,
      classMix: [{ requestClassId: "query" as never, weight: 1 }],
      arrivalModel: options.arrivalModel ?? "deterministic",
    },
    seed: options.seed ?? 1,
  };
}

export interface AsyncOptions {
  readonly ratePerSecond?: number;
  readonly durationMs?: number;
  readonly seed?: number;
  readonly jobCpuTimeMs?: number;
  readonly workerConcurrency?: number;
  /** Replicas of the worker: each one consumes from the queue on its own. */
  readonly workerReplicas?: number;
  readonly workerCores?: number;
  readonly maxMessages?: number;
  readonly retentionMs?: number;
  readonly arrivalModel?: "poisson" | "deterministic";
}

/**
 * A client calls an application server, which publishes a message to a queue; a worker turns
 * each message into a job. The path is api, queue, worker.
 */
export function asyncInput(options: AsyncOptions = {}): SimulationInput {
  const base = { name: "N", hostId: null, resourceLimits: {} } as const;
  const link = (id: string, sourceNodeId: string, targetNodeId: string) => ({
    id,
    sourceNodeId,
    targetNodeId,
    connection: connection({}, false, true),
  });
  const step = (nodeId: string, cpuTimeMs: number) => ({
    nodeId: nodeId as never,
    cpuTimeMs,
    diskIops: 0,
    connectionHoldTimeMs: 0,
  });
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
      {
        ...base,
        id: "queue",
        kind: "message-queue",
        maxMessages: options.maxMessages ?? 10_000,
        retentionMs: options.retentionMs ?? 3_600_000,
      },
      {
        ...base,
        id: "worker",
        kind: "worker",
        replicas: options.workerReplicas ?? 1,
        coresPerReplica: options.workerCores ?? 4,
        concurrencyPerReplica: options.workerConcurrency ?? 4,
      },
    ],
    edges: [
      link("e-api", "client", "api"),
      link("e-queue", "api", "queue"),
      link("e-worker", "queue", "worker"),
    ],
    requestClasses: [
      {
        id: "upload" as never,
        name: "upload",
        clientTimeoutMs: 600_000,
        steps: [step("api", 1), step("queue", 1), step("worker", options.jobCpuTimeMs ?? 100)],
      },
    ],
    workload: {
      profile: { kind: "constant", requestsPerSecond: options.ratePerSecond ?? 10 },
      durationMs: options.durationMs ?? 10_000,
      classMix: [{ requestClassId: "upload" as never, weight: 1 }],
      arrivalModel: options.arrivalModel ?? "deterministic",
    },
    seed: options.seed ?? 1,
  };
}
