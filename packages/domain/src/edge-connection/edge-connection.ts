import { z } from "zod";
import type { PortKind } from "../architecture/port";

export const EDGE_PROTOCOLS = ["http", "grpc", "tcp", "sql", "amqp"] as const;
export const edgeProtocolSchema = z.enum(EDGE_PROTOCOLS);
export type EdgeProtocol = z.infer<typeof edgeProtocolSchema>;

export const RETRY_BACKOFF_STRATEGIES = ["none", "fixed", "exponential"] as const;
export const retryBackoffSchema = z.enum(RETRY_BACKOFF_STRATEGIES);
export type RetryBackoff = z.infer<typeof retryBackoffSchema>;

/** Most replicas whose weights one connection can list. */
export const MAX_REPLICA_WEIGHTS = 1000;

/** Hard cap so that a misconfigured edge cannot amplify load without bound. */
export const MAX_RETRIES_PER_EDGE = 10;

/**
 * How two connected nodes talk: network behavior and the retry policy of the caller.
 * Retries are always bounded, and the timeout is explicit (`null` defers to the client timeout).
 */
export const edgeConnectionSchema = z
  .object({
    protocol: edgeProtocolSchema,
    /** One way network latency added to every call along the edge, in milliseconds. */
    latencyMs: z.number().nonnegative(),
    /** The caller gives up after this long, or `null` to rely on the client timeout alone. */
    timeoutMs: z.number().positive().nullable(),
    maxRetries: z.number().int().min(0).max(MAX_RETRIES_PER_EDGE),
    retryBackoff: retryBackoffSchema,
    retryBackoffBaseMs: z.number().nonnegative(),
    /** Random spread applied to each backoff delay, from 0 (none) to 1 (up to the full delay). */
    retryJitterRatio: z.number().min(0).max(1),
    /** Whether work started downstream stops when the caller's deadline expires. */
    propagateDeadline: z.boolean(),
    /**
     * For a connection that leaves a load balancer: the share of the traffic each replica of the
     * target receives, as relative weights by position. Empty or absent means equal shares. It
     * belongs to the relation between the balancer and its target, so it is stored here, and it
     * is configuration: whether a replica is healthy is state of a run and is never saved.
     */
    replicaWeights: z.array(z.number().positive()).max(MAX_REPLICA_WEIGHTS).readonly().optional(),
  })
  .readonly();
export type EdgeConnection = z.infer<typeof edgeConnectionSchema>;

export const DEFAULT_EDGE_CONNECTION: EdgeConnection = Object.freeze({
  protocol: "http",
  latencyMs: 1,
  timeoutMs: null,
  maxRetries: 0,
  retryBackoff: "none",
  retryBackoffBaseMs: 0,
  retryJitterRatio: 0,
  propagateDeadline: false,
  replicaWeights: [],
});

const DEFAULT_PROTOCOL_BY_PORT_KIND: Readonly<Record<PortKind, EdgeProtocol>> = {
  request: "http",
  sql: "sql",
  cache: "tcp",
  message: "amqp",
};

/** A new edge starts with the default connection and the protocol that fits its port kind. */
export function createDefaultEdgeConnection(portKind: PortKind): EdgeConnection {
  return { ...DEFAULT_EDGE_CONNECTION, protocol: DEFAULT_PROTOCOL_BY_PORT_KIND[portKind] };
}
