import { z } from "zod";
import { DEFAULT_EDGE_CONNECTION, edgeConnectionSchema } from "../edge-connection";
import { edgeIdSchema, nodeIdSchema, portIdSchema } from "./identifiers";

export const edgeSchema = z
  .object({
    id: edgeIdSchema,
    sourceNodeId: nodeIdSchema,
    sourcePortId: portIdSchema,
    targetNodeId: nodeIdSchema,
    targetPortId: portIdSchema,
    connection: edgeConnectionSchema.default(DEFAULT_EDGE_CONNECTION),
  })
  .readonly();
export type Edge = z.infer<typeof edgeSchema>;
