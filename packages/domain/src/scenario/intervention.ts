import { z } from "zod";
import { createIdentifierSchema } from "../identifier";
import { nodeIdSchema } from "../architecture";

export const interventionIdSchema = createIdentifierSchema().brand<"InterventionId">();
export type InterventionId = z.infer<typeof interventionIdSchema>;

export const interventionActionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("fail-node"), nodeId: nodeIdSchema }).readonly(),
  z.object({ kind: z.literal("recover-node"), nodeId: nodeIdSchema }).readonly(),
  z
    .object({
      kind: z.literal("scale-node-replicas"),
      nodeId: nodeIdSchema,
      replicas: z.number().int().positive(),
    })
    .readonly(),
  z
    .object({
      kind: z.literal("add-cache"),
      /** Identifier of the cache the action creates: it must not exist in the architecture. */
      nodeId: nodeIdSchema,
      name: z.string().min(1),
      /** The component that calls the cache, which today calls `beforeNodeId` directly. */
      afterNodeId: nodeIdSchema,
      /** The component the cache stands in front of: the cache is consulted before it. */
      beforeNodeId: nodeIdSchema,
      /** CPU the cache lookup takes, in milliseconds. */
      cpuTimeMs: z.number().nonnegative(),
      keyspaceSize: z.number().int().positive(),
      zipfExponent: z.number().nonnegative(),
      itemSizeBytes: z.number().positive(),
      memoryBytes: z.number().positive(),
      ttlMs: z.number().positive().nullable(),
    })
    .readonly(),
]);
export type InterventionAction = z.infer<typeof interventionActionSchema>;

/**
 * A change applied to the system while a simulation runs. It is stamped with virtual time, so
 * an execution is fully described by the scenario seed plus this log.
 */
export const interventionSchema = z
  .object({
    id: interventionIdSchema,
    atVirtualTimeMs: z.number().nonnegative(),
    action: interventionActionSchema,
  })
  .readonly();
export type Intervention = z.infer<typeof interventionSchema>;
