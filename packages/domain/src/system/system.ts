import { z } from "zod";
import { createIdentifierSchema } from "../identifier";

export const systemIdSchema = createIdentifierSchema().brand<"SystemId">();
export type SystemId = z.infer<typeof systemIdSchema>;

/**
 * A logical system (C4 level 1 grouping). It is a tag applied to nodes and has no effect on
 * simulation: the physical hierarchy (host nesting) is independent of it.
 */
export const systemSchema = z
  .object({
    id: systemIdSchema,
    name: z.string().min(1),
    description: z.string().optional(),
  })
  .readonly();
export type System = z.infer<typeof systemSchema>;
