import {
  boundedCapacity,
  createResourceUsage,
  type ResourceKind,
  type ResourceUsage,
  type SimulationNode,
} from "@scalelab/simulation-core";
import {
  calculateHostMemoryDemand,
  calculateMemoryCapacity,
  calculateNetworkCapacity,
} from "../capacity";

/** What one node asks of the resources it shares with the others on its host. */
export interface NodeSharedDemand {
  readonly nodeId: string;
  readonly cpuCores: number;
  readonly diskIops: number;
  readonly networkBitsPerSecond: number;
}

export interface HostContention {
  readonly hostId: string;
  /** Usage of each shared pool: CPU, disk IOPS, network and memory. */
  readonly pools: readonly ResourceUsage[];
  /**
   * How many times slower the shared rate-based resources (CPU, disk, network) make the nodes
   * on the host when their combined demand exceeds the host's capacity. 1 means no slowdown.
   */
  readonly slowdown: number;
  /** Combined demand of the nested nodes on each rate-based resource. */
  readonly demandByNode: readonly NodeSharedDemand[];
}

/** Resources whose demand is a rate and is shared by processor sharing. */
const RATE_RESOURCES: readonly ResourceKind[] = ["cpu", "disk-iops", "network"];

/**
 * Contention for the resource pools of a physical server.
 *
 * Nodes nested in the same server share its CPU, disk and network by processor sharing: while
 * their combined demand is within the pool, each one gets what it asks for. Once demand exceeds
 * the pool, the pool is divided in proportion to demand, so every node gets only 1/s of what it
 * needs, where s is demand divided by capacity. Memory is an allocation, not a rate, so an
 * overcommitted host is reported as saturated without a slowdown factor.
 */
export function analyzeHostContention(
  host: SimulationNode,
  nodes: readonly SimulationNode[],
  demands: readonly NodeSharedDemand[],
): HostContention | null {
  if (host.kind !== "physical-server") {
    return null;
  }
  const nested = demands.filter((demand) =>
    nodes.some((node) => node.id === demand.nodeId && node.hostId === host.id),
  );
  const total = (pick: (demand: NodeSharedDemand) => number): number =>
    nested.reduce((sum, demand) => sum + pick(demand), 0);

  const cpuCapacity = boundedCapacity(
    Math.min(host.cpuCores, host.resourceLimits.cpuCores ?? host.cpuCores),
  );
  const diskCapacity = boundedCapacity(
    Math.min(host.diskIops, host.resourceLimits.diskIops ?? host.diskIops),
  );
  const networkCapacity =
    calculateNetworkCapacity(host) ?? boundedCapacity(host.networkBandwidthBitsPerSecond);
  const memoryCapacity = calculateMemoryCapacity(host) ?? boundedCapacity(host.memoryBytes);

  const pools: ResourceUsage[] = [
    createResourceUsage(
      "cpu",
      total((demand) => demand.cpuCores),
      cpuCapacity,
      "cores",
    ),
    createResourceUsage(
      "disk-iops",
      total((demand) => demand.diskIops),
      diskCapacity,
      "IOPS",
    ),
    createResourceUsage(
      "network",
      total((demand) => demand.networkBitsPerSecond),
      networkCapacity,
      "bit/s",
    ),
    createResourceUsage(
      "memory",
      calculateHostMemoryDemand(host.id, nodes),
      memoryCapacity,
      "bytes",
    ),
  ];
  const slowdown = pools
    .filter((pool) => RATE_RESOURCES.includes(pool.resource))
    .reduce((largest, pool) => Math.max(largest, pool.utilization), 1);

  return { hostId: host.id, pools, slowdown, demandByNode: nested };
}

/**
 * Utilization a node experiences once the shared pool of its host is taken into account. A node
 * on a saturated host gets only 1/slowdown of the CPU it needs, so it cannot be less loaded than
 * the host itself.
 */
export function applyHostSlowdown(ownUtilization: number, hostSlowdown: number): number {
  return Math.max(ownUtilization, hostSlowdown > 1 ? hostSlowdown : 0);
}

/** Service time of a node on a host, stretched by the host's slowdown. */
export function stretchServiceTime(serviceTimeMs: number, hostSlowdown: number): number {
  return serviceTimeMs * Math.max(1, hostSlowdown);
}
