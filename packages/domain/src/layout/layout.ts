import { z } from "zod";

const finiteNumber = z.number().refine(Number.isFinite, "Coordinates must be finite");

/** Canvas position of a node, in canvas units. Presentation data, ignored by the engines. */
export const nodePositionSchema = z.object({ x: finiteNumber, y: finiteNumber }).readonly();
export type NodePosition = z.infer<typeof nodePositionSchema>;

/**
 * Where nodes sit on the canvas, keyed by node id. Kept apart from the architecture so that
 * moving a node never changes what is simulated.
 */
export const layoutSchema = z
  .object({
    nodePositions: z.record(z.string(), nodePositionSchema).readonly(),
  })
  .readonly();
export type Layout = z.infer<typeof layoutSchema>;
