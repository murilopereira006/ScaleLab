import { z } from "zod";
import { edgeIdSchema, nodeIdSchema, portIdSchema } from "./identifiers";

export const edgeSchema = z
  .object({
    id: edgeIdSchema,
    sourceNodeId: nodeIdSchema,
    sourcePortId: portIdSchema,
    targetNodeId: nodeIdSchema,
    targetPortId: portIdSchema,
  })
  .readonly();
export type Edge = z.infer<typeof edgeSchema>;
