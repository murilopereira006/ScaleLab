import type { z } from "zod";
import { createIdentifierSchema } from "../identifier";

export const nodeIdSchema = createIdentifierSchema().brand<"NodeId">();
export type NodeId = z.infer<typeof nodeIdSchema>;

export const edgeIdSchema = createIdentifierSchema().brand<"EdgeId">();
export type EdgeId = z.infer<typeof edgeIdSchema>;

export const portIdSchema = createIdentifierSchema().brand<"PortId">();
export type PortId = z.infer<typeof portIdSchema>;

export const componentTypeIdSchema = createIdentifierSchema().brand<"ComponentTypeId">();
export type ComponentTypeId = z.infer<typeof componentTypeIdSchema>;
