import { z } from "zod";
import { edgeSchema } from "./edge";
import { nodeSchema } from "./node";

export const architectureSchema = z
  .object({
    name: z.string().min(1),
    nodes: z.array(nodeSchema).readonly(),
    edges: z.array(edgeSchema).readonly(),
  })
  .readonly();
export type Architecture = z.infer<typeof architectureSchema>;
