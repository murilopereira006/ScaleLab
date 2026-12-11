import { z } from "zod";
import { portIdSchema } from "./identifiers";

/**
 * What flows through a port. Two ports can only be connected when their kinds match,
 * which prevents, for example, wiring a database query into a message queue.
 */
export const PORT_KINDS = ["request", "sql", "cache", "message"] as const;
export const portKindSchema = z.enum(PORT_KINDS);
export type PortKind = z.infer<typeof portKindSchema>;

export const PORT_DIRECTIONS = ["input", "output"] as const;
export const portDirectionSchema = z.enum(PORT_DIRECTIONS);
export type PortDirection = z.infer<typeof portDirectionSchema>;

export const portSchema = z
  .object({
    id: portIdSchema,
    name: z.string().min(1),
    direction: portDirectionSchema,
    kind: portKindSchema,
  })
  .readonly();
export type Port = z.infer<typeof portSchema>;
