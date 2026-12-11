import { z } from "zod";

const positiveFinite = z.number().positive();

/**
 * Shared resource pools of a physical host. Nodes nested in the host compete for them
 * (processor sharing). Each pool is declared explicitly: capacity is never implicitly infinite.
 *
 * A host is a `physical-server` node; nodes reference it through `hostId`.
 */
export const hostResourcesSchema = z
  .object({
    cpuCores: positiveFinite,
    memoryBytes: positiveFinite,
    diskCapacityBytes: positiveFinite,
    diskIops: positiveFinite,
    networkBandwidthBitsPerSecond: positiveFinite,
  })
  .readonly();
export type HostResources = z.infer<typeof hostResourcesSchema>;

/**
 * Optional per-node caps inside the host's pools. A pool without a limit is bounded only
 * by the host itself, which keeps the host the sole owner of capacity.
 */
export const nodeResourceLimitsSchema = z
  .object({
    cpuCores: positiveFinite.optional(),
    memoryBytes: positiveFinite.optional(),
    diskIops: positiveFinite.optional(),
    networkBandwidthBitsPerSecond: positiveFinite.optional(),
  })
  .readonly();
export type NodeResourceLimits = z.infer<typeof nodeResourceLimitsSchema>;
