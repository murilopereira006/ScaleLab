import type { CallTreeStep, SimulationInput, SimulationNode } from "@scalelab/simulation-core";

/** Settings of the analysis that the architecture itself does not carry. */
export interface AnalyticalOptions {
  /**
   * Weight of each replica, by load balancer, for the weighted strategy. When given it replaces
   * the weights stored on the connection from the balancer to the node; it is for experiments
   * and tests. Missing counts as 1.
   */
  readonly replicaWeights?: Readonly<Record<string, readonly number[]>>;
}

/** The part of the flow the balancer needs: which nodes the steps run on and how they are reached. */
interface BalancedClassFlow {
  readonly steps: readonly { readonly nodeId: string }[];
  readonly tree: readonly CallTreeStep[];
}

/**
 * The share of the calls each replica of a node receives, or null when the node is not balanced
 * replica by replica (it has no balancer in front, or a single replica) and stays one pool.
 *
 * Round robin and least connections spread the calls evenly among identical replicas; the
 * weighted strategy follows the weights of the connection from the balancer to the node.
 */
export function calculateReplicaShares(
  node: SimulationNode,
  input: Pick<SimulationInput, "nodes" | "edges">,
  classes: readonly BalancedClassFlow[],
  options: AnalyticalOptions = {},
): number[] | null {
  if ((node.kind !== "application-server" && node.kind !== "worker") || node.replicas < 2) {
    return null;
  }
  for (const requestClass of classes) {
    for (const step of requestClass.tree) {
      const balancerId = step.loadBalancerIds.at(-1);
      const balancer = input.nodes.find((candidate) => candidate.id === balancerId);
      if (
        requestClass.steps[step.index]?.nodeId !== node.id ||
        balancer?.kind !== "load-balancer"
      ) {
        continue;
      }
      // The weights live on the connection from the balancer to the node, unless overridden.
      const stored =
        input.edges.find(
          (edge) => edge.sourceNodeId === balancer.id && edge.targetNodeId === node.id,
        )?.connection.replicaWeights ?? [];
      const given = options.replicaWeights?.[balancer.id] ?? stored;
      const weights = Array.from({ length: node.replicas }, (_, index) =>
        balancer.strategy === "weighted" ? (given[index] ?? 1) : 1,
      );
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      return weights.map((weight) => weight / total);
    }
  }
  return null;
}
