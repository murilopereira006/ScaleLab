import { z } from "zod";
import { edgeSchema } from "./edge";
import { systemSchema } from "../system";
import { nodeSchema } from "./node";

export const architectureSchema = z
  .object({
    name: z.string().min(1),
    nodes: z.array(nodeSchema).readonly(),
    edges: z.array(edgeSchema).readonly(),
    systems: z.array(systemSchema).readonly().default([]),
  })
  .readonly();
export type Architecture = z.infer<typeof architectureSchema>;
