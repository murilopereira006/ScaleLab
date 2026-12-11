import { z } from "zod";
import { nodeResourceLimitsSchema } from "../host";
import { systemIdSchema } from "../system";
import { componentTypeIdSchema, nodeIdSchema } from "./identifiers";

export const nodeSchema = z
  .object({
    id: nodeIdSchema,
    componentType: componentTypeIdSchema,
    name: z.string().min(1),
    /** Component specific settings. Validated against the component definition's schema. */
    config: z.record(z.string(), z.unknown()).readonly(),
    /** Physical nesting: the `physical-server` node whose resource pools this node shares. */
    hostId: nodeIdSchema.optional(),
    resourceLimits: nodeResourceLimitsSchema.optional(),
    /** Logical grouping tags. A node may belong to several systems, and a host may serve many. */
    systemIds: z.array(systemIdSchema).readonly().default([]),
  })
  .readonly();
export type Node = z.infer<typeof nodeSchema>;
