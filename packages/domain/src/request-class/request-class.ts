import { z } from "zod";
import { createIdentifierSchema } from "../identifier";
import { nodeIdSchema } from "../architecture";

export const requestClassIdSchema = createIdentifierSchema().brand<"RequestClassId">();
export type RequestClassId = z.infer<typeof requestClassIdSchema>;

/**
 * Query categories a SQL database prices differently. The cost of each category is a property
 * of the database node; a request step only states which category it issues.
 */
export const QUERY_TYPES = ["point-read", "range-read", "write"] as const;
export const queryTypeSchema = z.enum(QUERY_TYPES);
export type QueryType = z.infer<typeof queryTypeSchema>;

const nonNegative = z.number().nonnegative();

/** What a request asks of one node while it passes through it. */
export const requestStepSchema = z
  .object({
    nodeId: nodeIdSchema,
    /** CPU time consumed on the node, in milliseconds of one core. */
    cpuTimeMs: nonNegative,
    diskIops: nonNegative.default(0),
    /** How long the step keeps a connection or concurrency slot busy, in milliseconds. */
    connectionHoldTimeMs: nonNegative.default(0),
    queryType: queryTypeSchema.optional(),
  })
  .readonly();
export type RequestStep = z.infer<typeof requestStepSchema>;

/**
 * A request class owns its call path: an ordered, linear list of steps. Nodes never decide
 * routing; they only consume the resources each step demands.
 */
export const requestClassSchema = z
  .object({
    id: requestClassIdSchema,
    name: z.string().min(1),
    steps: z.array(requestStepSchema).min(1).readonly(),
    /** The client gives up after this long; downstream work already started keeps running. */
    clientTimeoutMs: z.number().positive(),
  })
  .readonly();
export type RequestClass = z.infer<typeof requestClassSchema>;
