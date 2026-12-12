import type { AnalyticalResult } from "@scalelab/analytical-engine";
import { HOURS_PER_MONTH, BYTES_PER_GIB } from "@scalelab/cost-estimator";
import type { SimulationInput } from "@scalelab/simulation-core";

/** What the estimate assumes where the project does not say. It is shown next to the figures. */
export interface CostAssumptions {
  /** Hours the architecture runs for the estimate: a month by default. */
  readonly hours: number;
  /** Size of each response sent to a client, in bytes, for the traffic that leaves. */
  readonly bytesPerResponse: number;
  /** Memory kept for each core of an application server, worker or database, in GiB. */
  readonly memoryGibPerCore: number;
  /** Cores of the instance that holds a cache. */
  readonly cacheCores: number;
  /** IOPS that come with the storage and are not charged. */
  readonly includedIops: number;
}

export const DEFAULT_ASSUMPTIONS: CostAssumptions = {
  hours: HOURS_PER_MONTH,
  bytesPerResponse: 10 * 1024,
  memoryGibPerCore: 4,
  cacheCores: 1,
  includedIops: 0,
};

/** What a component keeps provisioned and what flows through it, for the period. */
export interface ComponentFootprint {
  readonly componentId: string;
  readonly name: string;
  /** The cost models that price the component (from its definition). */
  readonly models: readonly string[];
  readonly cores: number;
  readonly memoryGib: number;
  readonly storageGib: number;
  readonly provisionedIops: number;
  readonly egressGib: number;
  readonly messages: number;
  /** Share of the cores that is busy, from 0 to 1, for the power of a machine of your own. */
  readonly averageUtilization: number;
}

const SECONDS_PER_HOUR = 3600;

/**
 * The footprint of every component of the architecture. The load comes from the analytical
 * estimate at the peak of the workload, held for the whole period: a figure on the safe side.
 * A component nested in a server is not charged for cores or memory of its own, since the server
 * is: it would be paid twice.
 */
export function deriveFootprints(
  input: SimulationInput,
  analysis: AnalyticalResult | null,
  modelsOf: (componentType: string) => readonly string[],
  assumptions: CostAssumptions = DEFAULT_ASSUMPTIONS,
): readonly ComponentFootprint[] {
  const rateOf = (nodeId: string) =>
    analysis?.nodes.find((node) => node.nodeId === nodeId)?.arrivalRatePerSecond ?? 0;
  const busyOf = (nodeId: string) => {
    const node = analysis?.nodes.find((entry) => entry.nodeId === nodeId);
    const worst = node?.resources.find((usage) => usage.resource === node.worstResource);
    const utilization = worst?.utilization ?? 0;
    return Number.isFinite(utilization) ? Math.min(1, Math.max(0, utilization)) : 1;
  };
  const clientIds = new Set(
    input.nodes.filter((node) => node.kind === "traffic-generator").map((node) => node.id),
  );
  const answeredToClients = new Set(
    input.edges.filter((edge) => clientIds.has(edge.sourceNodeId)).map((edge) => edge.targetNodeId),
  );

  return input.nodes.map((node): ComponentFootprint => {
    const nested = node.hostId !== null;
    let cores = 0;
    let memoryGib = 0;
    let storageGib = 0;
    let provisionedIops = 0;
    let messages = 0;
    switch (node.kind) {
      case "physical-server":
        cores = node.cpuCores;
        memoryGib = node.memoryBytes / BYTES_PER_GIB;
        storageGib = node.diskCapacityBytes / BYTES_PER_GIB;
        provisionedIops = Math.max(0, node.diskIops - assumptions.includedIops);
        break;
      case "application-server":
      case "worker":
        cores = nested ? 0 : node.replicas * node.coresPerReplica;
        memoryGib = cores * assumptions.memoryGibPerCore;
        break;
      case "sql-database":
        cores = nested ? 0 : node.cpuCores;
        memoryGib = cores * assumptions.memoryGibPerCore;
        storageGib = nested ? 0 : node.storageBytes / BYTES_PER_GIB;
        provisionedIops = nested ? 0 : Math.max(0, node.diskIops - assumptions.includedIops);
        break;
      case "cache":
        cores = nested ? 0 : assumptions.cacheCores;
        memoryGib = nested ? 0 : node.memoryBytes / BYTES_PER_GIB;
        break;
      case "message-queue":
        messages = rateOf(node.id) * SECONDS_PER_HOUR * assumptions.hours;
        break;
      case "traffic-generator":
      case "load-balancer":
        break;
    }
    const egressBytes = answeredToClients.has(node.id)
      ? rateOf(node.id) * SECONDS_PER_HOUR * assumptions.hours * assumptions.bytesPerResponse
      : 0;
    return {
      componentId: node.id,
      name: node.name,
      models: modelsOf(node.kind),
      cores,
      memoryGib,
      storageGib,
      provisionedIops,
      egressGib: egressBytes / BYTES_PER_GIB,
      messages,
      averageUtilization: busyOf(node.id),
    };
  });
}
