import { boundedCapacity, type Capacity, type SimulationNode } from "@scalelab/simulation-core";

const MILLISECONDS_PER_SECOND = 1000;

/** The smaller of a provisioned amount and the cap a node was given inside its host. */
function applyLimit(provisioned: number, limit: number | undefined): number {
  return limit === undefined ? provisioned : Math.min(provisioned, limit);
}

/**
 * CPU a node can use, in cores, or null when the node does not run code (a traffic generator,
 * a load balancer, a cache or a queue). A cap set on a nested node lowers what it can use.
 */
export function calculateCpuCapacity(node: SimulationNode): Capacity | null {
  switch (node.kind) {
    case "application-server":
    case "worker":
      return boundedCapacity(
        applyLimit(node.replicas * node.coresPerReplica, node.resourceLimits.cpuCores),
      );
    case "sql-database":
    case "physical-server":
      return boundedCapacity(applyLimit(node.cpuCores, node.resourceLimits.cpuCores));
    case "traffic-generator":
    case "load-balancer":
    case "cache":
    case "message-queue":
      return null;
  }
}

/**
 * Requests a node can have in progress at once, or null when it has no such limit.
 * A request that waits for a dependency keeps its slot even though it uses no CPU.
 */
export function calculateConcurrencySlots(node: SimulationNode): Capacity | null {
  if (node.kind === "application-server") {
    return boundedCapacity(node.replicas * node.maxConcurrencyPerReplica);
  }
  return node.kind === "worker"
    ? boundedCapacity(node.replicas * node.concurrencyPerReplica)
    : null;
}

/** Requests that can wait for a free slot before new ones are rejected. */
export function calculateWaitingRoom(node: SimulationNode): number | null {
  return node.kind === "application-server" ? node.replicas * node.maxQueueLengthPerReplica : null;
}

/** CPU in use, in cores: requests per second times the CPU time each one needs. */
export function calculateCpuDemand(arrivalRatePerSecond: number, cpuTimeMs: number): number {
  return (arrivalRatePerSecond * cpuTimeMs) / MILLISECONDS_PER_SECOND;
}

/**
 * Slots in use according to Little's law: L = lambda * W, where W is how long a request keeps
 * its slot, waiting for dependencies included.
 */
export function calculateConcurrencyDemand(
  arrivalRatePerSecond: number,
  holdTimeMs: number,
): number {
  return (arrivalRatePerSecond * holdTimeMs) / MILLISECONDS_PER_SECOND;
}
