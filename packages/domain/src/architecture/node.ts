import { z } from "zod";
import { componentTypeIdSchema, nodeIdSchema } from "./identifiers";

export const nodeSchema = z
  .object({
    id: nodeIdSchema,
    componentType: componentTypeIdSchema,
    name: z.string().min(1),
    /** Component specific settings. Validated against the component definition's schema. */
    config: z.record(z.string(), z.unknown()).readonly(),
  })
  .readonly();
export type Node = z.infer<typeof nodeSchema>;
