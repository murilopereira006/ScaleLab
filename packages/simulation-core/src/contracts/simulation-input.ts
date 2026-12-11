import { edgeConnectionSchema, requestClassSchema, workloadSchema } from "@scalelab/domain";
import { z } from "zod";
import { closedPopulationSchema } from "../workload/closed-population";

const positive = z.number().positive();
const nonNegative = z.number().nonnegative();

const resourceLimitsSchema = z
  .object({
    cpuCores: positive.optional(),
    memoryBytes: positive.optional(),
    diskIops: positive.optional(),
    networkBandwidthBitsPerSecond: positive.optional(),
  })
  .readonly();

/** Fields every node has. */
const nodeBaseShape = {
  id: z.string().min(1),
  name: z.string().min(1),
  /** The physical server whose resource pools the node shares, or null when it has its own. */
  hostId: z.string().min(1).nullable(),
  resourceLimits: resourceLimitsSchema,
};

export const SIMULATION_NODE_KINDS = [
  "traffic-generator",
  "physical-server",
  "application-server",
  "load-balancer",
  "sql-database",
  "cache",
  "message-queue",
  "worker",
] as const;
export type SimulationNodeKind = (typeof SIMULATION_NODE_KINDS)[number];

/**
 * A node as the engines see it: the component type plus the settings the models need.
 * Every capacity is explicit, so no resource is infinite by omission.
 */
export const simulationNodeSchema = z.discriminatedUnion("kind", [
  z.object({ ...nodeBaseShape, kind: z.literal("traffic-generator") }).readonly(),
  z
    .object({
      ...nodeBaseShape,
      kind: z.literal("physical-server"),
      cpuCores: positive,
      memoryBytes: positive,
      diskCapacityBytes: positive,
      diskIops: positive,
      networkBandwidthBitsPerSecond: positive,
    })
    .readonly(),
  z
    .object({
      ...nodeBaseShape,
      kind: z.literal("application-server"),
      replicas: z.number().int().positive(),
      coresPerReplica: positive,
      maxConcurrencyPerReplica: z.number().int().positive(),
      maxQueueLengthPerReplica: z.number().int().nonnegative(),
    })
    .readonly(),
  z
    .object({
      ...nodeBaseShape,
      kind: z.literal("load-balancer"),
      strategy: z.enum(["round-robin", "least-connections", "weighted"]),
      /**
       * How the balancer finds out that a replica went down or came back, or absent when it does
       * not (it keeps sending calls to a dead replica). This is configuration; whether a replica
       * is healthy at a given moment is state of a run and is not part of the input.
       */
      healthCheck: z
        .object({ detectionMs: nonNegative, recoveryMs: nonNegative })
        .readonly()
        .nullable()
        .optional(),
    })
    .readonly(),
  z
    .object({
      ...nodeBaseShape,
      kind: z.literal("sql-database"),
      maxConnections: z.number().int().positive(),
      cpuCores: positive,
      diskIops: positive,
      storageBytes: positive,
    })
    .readonly(),
  z
    .object({
      ...nodeBaseShape,
      kind: z.literal("cache"),
      keyspaceSize: z.number().int().positive(),
      zipfExponent: nonNegative,
      itemSizeBytes: positive,
      memoryBytes: positive,
      ttlMs: positive.nullable(),
    })
    .readonly(),
  z
    .object({
      ...nodeBaseShape,
      kind: z.literal("message-queue"),
      maxMessages: z.number().int().positive(),
      retentionMs: positive,
    })
    .readonly(),
  z
    .object({
      ...nodeBaseShape,
      kind: z.literal("worker"),
      replicas: z.number().int().positive(),
      coresPerReplica: positive,
      concurrencyPerReplica: z.number().int().positive(),
    })
    .readonly(),
]);
export type SimulationNode = z.infer<typeof simulationNodeSchema>;

export const simulationEdgeSchema = z
  .object({
    id: z.string().min(1),
    sourceNodeId: z.string().min(1),
    targetNodeId: z.string().min(1),
    connection: edgeConnectionSchema,
  })
  .readonly();
export type SimulationEdge = z.infer<typeof simulationEdgeSchema>;

/** Everything an engine needs to analyze or simulate one scenario. */
export const simulationInputSchema = z
  .object({
    nodes: z.array(simulationNodeSchema).readonly(),
    edges: z.array(simulationEdgeSchema).readonly(),
    requestClasses: z.array(requestClassSchema).min(1).readonly(),
    workload: workloadSchema,
    seed: z.number().int().min(0),
    /**
     * Time at the start of the run, in milliseconds, that the metrics leave out: the system starts
     * empty and takes a while to settle, so what happens in that transient is not measured.
     * Absent means nothing is left out.
     */
    warmupMs: nonNegative.optional(),
    /**
     * Makes the workload closed: this many users who think between requests, instead of arrivals
     * that follow the profile. The classes are chosen by the weights of the mix, and the duration of
     * the workload is how long the users keep going. Absent means an open workload.
     */
    population: closedPopulationSchema.optional(),
  })
  .readonly();
export type SimulationInput = z.infer<typeof simulationInputSchema>;
