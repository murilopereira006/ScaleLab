import type { SimulationInput } from "@scalelab/simulation-core";

/** Knobs of the small architectures the tests build. Everything has a sensible default. */
export interface ChainOptions {
  /** Application servers in the chain: the client calls the first, which calls the second... */
  readonly steps?: number;
  readonly ratePerSecond?: number;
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
        ? [{ ...base, id: "lb", kind: "load-balancer" as const, strategy: "round-robin" as const }]
        : []),
      ...names.map((id, index) => ({
        ...base,
        id,
        hostId: options.hostCores === undefined ? null : "host",
        kind: "application-server" as const,
        replicas: 1,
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
          connection: connection(
            options,
            options.propagateDeadline === "all" ||
              (options.propagateDeadline === "downstream" && index > 0),
            options.policyEdges !== "first" || (index === 0 && options.withLoadBalancer !== true),
          ),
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
      profile: { kind: "constant", requestsPerSecond: options.ratePerSecond ?? 50 },
      durationMs: options.durationMs ?? 10_000,
      classMix: [{ requestClassId: "web" as never, weight: 1 }],
      arrivalModel: options.arrivalModel ?? "poisson",
    },
    seed: options.seed ?? 1,
  };
}
