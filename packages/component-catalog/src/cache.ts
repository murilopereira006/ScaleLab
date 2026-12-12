import { componentTypeIdSchema, defineNodeDefinition, portIdSchema } from "@scalelab/application";
import { z } from "zod";

export const CACHE_TYPE_ID = componentTypeIdSchema.parse("cache");

const BYTES_PER_GIBIBYTE = 1024 ** 3;

/**
 * Inputs of the hit ratio model: how many distinct keys exist, how skewed their popularity
 * is (Zipf), how big each item is, how much memory the cache has and how long items live.
 * The hit ratio is derived from these values, never typed in by the user.
 */
export const cacheConfigSchema = z.object({
  keyspaceSize: z.number().int().positive(),
  /** Zipf exponent of key popularity. 0 means uniform; larger values mean more skew. */
  zipfExponent: z.number().nonnegative(),
  itemSizeBytes: z.number().positive(),
  memoryBytes: z.number().positive(),
  /** Time to live of an item in milliseconds, or null when items never expire. */
  ttlMs: z.number().positive().nullable(),
});
export type CacheConfig = z.infer<typeof cacheConfigSchema>;

export const cacheDefinition = defineNodeDefinition<CacheConfig>({
  type: CACHE_TYPE_ID,
  displayName: "Cache",
  description: "In-memory cache whose hit ratio follows from popularity, size, memory and TTL.",
  category: "storage",
  ports: [
    {
      id: portIdSchema.parse("lookups"),
      name: "Lookups",
      direction: "input",
      kind: "cache",
    },
  ],
  configSchema: cacheConfigSchema,
  defaultConfig: {
    keyspaceSize: 1_000_000,
    zipfExponent: 0.99,
    itemSizeBytes: 1024,
    memoryBytes: BYTES_PER_GIBIBYTE,
    ttlMs: 300_000,
  },
  isSimulatable: true,
  simulationModel: {
    analytical: ["cache"],
    discreteEvent: ["cacheHitRatio"],
    documentation: "cache-che.md",
  },
  costModel: {
    models: ["compute"],
    note: "Memory and cores of the instance that holds the items.",
  },
});
