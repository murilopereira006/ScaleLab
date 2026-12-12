import { analyzeArchitecture } from "@scalelab/analytical-engine";
import type { SimulationInput } from "@scalelab/simulation-core";

/** How a node is simulated: as a flow of rates, or request by request. */
export type SimulationMode = "fluid" | "discrete";

/** Why a node runs in discrete-event mode. */
export type DiscreteReason = "busy" | "next-to-busy" | "shares-host";

export interface ModePlan {
  readonly modes: ReadonlyMap<string, SimulationMode>;
  /** The reason of every node in discrete mode. */
  readonly reasons: ReadonlyMap<string, DiscreteReason>;
  /** Utilization of the most loaded resource of each node at the peak of the workload. */
  readonly utilizationAtPeak: ReadonlyMap<string, number>;
  /** Utilization from which a node counts as busy. */
  readonly threshold: number;
}

/** Utilization, at the peak of the workload, from which a node is simulated request by request. */
export const DEFAULT_BUSY_THRESHOLD = 0.7;

/**
 * Decides, before the run, which nodes are simulated request by request. A node is busy when its
 * most loaded resource reaches the threshold at the peak of the workload: queues form there and a
 * flow of averages cannot show them. The direct neighbors of busy nodes go with them, so that the
 * edge between the two modes lies between nodes that are far from saturation. Nodes nested in the
 * same server share its resources, so they stay in one mode: if one is discrete, they all are.
 */
export function planModes(
  input: SimulationInput,
  threshold: number = DEFAULT_BUSY_THRESHOLD,
  /**
   * Nodes that are already simulated request by request and stay so, each with the reason it had.
   * A node that holds queues and calls in progress cannot go back to a flow without losing them.
   */
  keep: ReadonlyMap<string, DiscreteReason> = new Map(),
): ModePlan {
  const analysis = analyzeArchitecture(input);
  const utilization = new Map<string, number>();
  for (const node of analysis.nodes) {
    const worst = node.resources.find((usage) => usage.resource === node.worstResource);
    utilization.set(node.nodeId, worst?.utilization ?? 0);
  }
  const isSimulated = (nodeId: string): boolean =>
    input.nodes.find((node) => node.id === nodeId)?.kind !== "traffic-generator";

  const reasons = new Map<string, DiscreteReason>();
  for (const [nodeId, reason] of keep) {
    if (isSimulated(nodeId) && input.nodes.some((node) => node.id === nodeId)) {
      reasons.set(nodeId, reason);
    }
  }
  const busy = input.nodes.filter(
    (node) =>
      isSimulated(node.id) &&
      !(
        Number.isFinite(utilization.get(node.id) ?? 0) &&
        (utilization.get(node.id) ?? 0) < threshold
      ),
  );
  for (const node of busy) {
    if (!reasons.has(node.id)) {
      reasons.set(node.id, "busy");
    }
  }
  for (const edge of input.edges) {
    for (const [from, to] of [
      [edge.sourceNodeId, edge.targetNodeId],
      [edge.targetNodeId, edge.sourceNodeId],
    ] as const) {
      if (reasons.get(from) === "busy" && isSimulated(to) && !reasons.has(to)) {
        reasons.set(to, "next-to-busy");
      }
    }
  }
  // A cache between two nodes that are simulated one by one is simulated too: a flow of averages
  // cannot decide which of the calls it receives reach the node behind it.
  for (const requestClass of input.requestClasses) {
    const nodeIds = requestClass.steps.map((step) => step.nodeId);
    const discrete = nodeIds.map((nodeId) => reasons.has(nodeId));
    nodeIds.forEach((nodeId, index) => {
      if (
        input.nodes.find((node) => node.id === nodeId)?.kind === "cache" &&
        !reasons.has(nodeId) &&
        discrete.slice(0, index).some(Boolean) &&
        discrete.slice(index + 1).some(Boolean)
      ) {
        reasons.set(nodeId, "next-to-busy");
      }
    });
  }
  // Nodes that share a server move together.
  const hostOf = (nodeId: string): string | null => {
    const node = input.nodes.find((candidate) => candidate.id === nodeId);
    return node === undefined ? null : node.kind === "physical-server" ? node.id : node.hostId;
  };
  const discreteHosts = new Set(
    [...reasons.keys()].flatMap((nodeId) => {
      const host = hostOf(nodeId);
      return host === null ? [] : [host];
    }),
  );
  for (const node of input.nodes) {
    const host = hostOf(node.id);
    if (host !== null && discreteHosts.has(host) && !reasons.has(node.id) && isSimulated(node.id)) {
      reasons.set(node.id, "shares-host");
    }
  }

  return {
    modes: new Map(
      input.nodes.map((node) => [node.id, reasons.has(node.id) ? "discrete" : "fluid"] as const),
    ),
    reasons,
    utilizationAtPeak: utilization,
    threshold,
  };
}
