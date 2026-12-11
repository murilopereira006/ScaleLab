import type { SimulationInput } from "@scalelab/simulation-core";

const base = { name: "N", hostId: null, resourceLimits: {} } as const;
const connection = {
  protocol: "http",
  latencyMs: 0,
  timeoutMs: null,
  maxRetries: 0,
  retryBackoff: "none",
  retryBackoffBaseMs: 0,
  retryJitterRatio: 0,
  propagateDeadline: false,
} as const;
const link = (id: string, sourceNodeId: string, targetNodeId: string) => ({
  id,
  sourceNodeId,
  targetNodeId,
  connection,
});

export interface ArchitectureOptions {
  readonly ratePerSecond: number;
  readonly dbCores?: number;
  readonly durationMs?: number;
  readonly seed?: number;
  readonly arrivalModel?: "poisson" | "deterministic";
  readonly profile?: SimulationInput["workload"]["profile"];
  readonly withHost?: boolean;
  /** Replicas of the last application server, which is the one that heats up when they are few. */
  readonly otherReplicas?: number;
  /** Milliseconds of CPU that each request needs on it. */
  readonly otherCpuTimeMs?: number;
}

/**
 * client, load balancer, four application servers, a database that heats up first, and a small
 * server called after the database: the path is api, db, other.
 */
export function webArchitecture(options: ArchitectureOptions): SimulationInput {
  const step = (nodeId: string, cpuTimeMs: number) => ({
    nodeId: nodeId as never,
    cpuTimeMs,
    diskIops: 0,
    connectionHoldTimeMs: 0,
  });
  return {
    nodes: [
      { ...base, id: "client", kind: "traffic-generator" },
      { ...base, id: "lb", kind: "load-balancer", strategy: "round-robin" },
      {
        ...base,
        id: "api",
        kind: "application-server",
        replicas: 1,
        coresPerReplica: 32,
        maxConcurrencyPerReplica: 2000,
        maxQueueLengthPerReplica: 2000,
      },
      {
        ...base,
        id: "db",
        kind: "sql-database",
        maxConnections: 500,
        cpuCores: options.dbCores ?? 4,
        diskIops: 100_000,
        storageBytes: 1e12,
      },
      {
        ...base,
        id: "other",
        kind: "application-server",
        replicas: options.otherReplicas ?? 1,
        coresPerReplica: 8,
        maxConcurrencyPerReplica: 1000,
        maxQueueLengthPerReplica: 1000,
      },
    ],
    edges: [
      link("e1", "client", "lb"),
      link("e2", "lb", "api"),
      link("e3", "api", "db"),
      link("e4", "api", "other"),
    ],
    requestClasses: [
      {
        id: "web" as never,
        name: "web",
        clientTimeoutMs: 60_000,
        steps: [step("api", 1), step("db", 4), step("other", options.otherCpuTimeMs ?? 2)],
      },
    ],
    workload: {
      profile: options.profile ?? { kind: "constant", requestsPerSecond: options.ratePerSecond },
      durationMs: options.durationMs ?? 20_000,
      classMix: [{ requestClassId: "web" as never, weight: 1 }],
      arrivalModel: options.arrivalModel ?? "poisson",
    },
    seed: options.seed ?? 1,
  };
}
