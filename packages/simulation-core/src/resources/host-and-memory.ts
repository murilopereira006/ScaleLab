import { boundedCapacity, type Capacity } from "../contracts/capacity";
import type { SimulationNode } from "../contracts/simulation-input";

const BITS_PER_BYTE = 8;

function applyLimit(provisioned: number, limit: number | undefined): number {
  return limit === undefined ? provisioned : Math.min(provisioned, limit);
}

/**
 * Network bandwidth of a node in bits per second. Only physical servers declare a link; a node
 * nested in one shares it, and a node outside any server has no modeled link (null).
 */
export function calculateNetworkCapacity(node: SimulationNode): Capacity | null {
  return node.kind === "physical-server"
    ? boundedCapacity(
        applyLimit(
          node.networkBandwidthBitsPerSecond,
          node.resourceLimits.networkBandwidthBitsPerSecond,
        ),
      )
    : null;
}

/** Memory a node can use, in bytes. A cache is bounded by its configured memory. */
export function calculateMemoryCapacity(node: SimulationNode): Capacity | null {
  switch (node.kind) {
    case "physical-server":
    case "cache":
      return boundedCapacity(applyLimit(node.memoryBytes, node.resourceLimits.memoryBytes));
    case "traffic-generator":
    case "application-server":
    case "load-balancer":
    case "sql-database":
    case "message-queue":
    case "worker":
      return null;
  }
}

/** Bytes needed to hold every key of a cache at once. */
export function calculateCacheWorkingSetBytes(cache: {
  keyspaceSize: number;
  itemSizeBytes: number;
}): number {
  return cache.keyspaceSize * cache.itemSizeBytes;
}

/** Items a cache can hold, given its memory and the size of an item. */
export function calculateCacheItemCapacity(cache: {
  memoryBytes: number;
  itemSizeBytes: number;
  resourceLimits: { memoryBytes?: number | undefined };
}): number {
  const memory = applyLimit(cache.memoryBytes, cache.resourceLimits.memoryBytes);
  return Math.floor(memory / cache.itemSizeBytes);
}

/**
 * Traffic a cache sends back, in bits per second: only hits return the item. The payload of
 * other calls is not modeled, because request steps do not declare message sizes.
 */
export function calculateCacheNetworkDemand(
  lookupRatePerSecond: number,
  hitRatio: number,
  itemSizeBytes: number,
): number {
  return lookupRatePerSecond * hitRatio * itemSizeBytes * BITS_PER_BYTE;
}

/**
 * Memory a host must provide for the components nested in it. Only caches declare memory; other
 * components do not state how much they need, so this is a lower bound.
 */
export function calculateHostMemoryDemand(
  hostId: string,
  nodes: readonly SimulationNode[],
): number {
  return nodes.reduce(
    (total, node) =>
      node.hostId === hostId && node.kind === "cache"
        ? total + applyLimit(node.memoryBytes, node.resourceLimits.memoryBytes)
        : total,
    0,
  );
}
