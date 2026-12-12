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

type LoadBalancerNode = Extract<SimulationNode, { kind: "load-balancer" }>;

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
  return createReplicaShareCalculator(input, classes, options)(node);
}

/**
 * The same as `calculateReplicaShares`, for every node of an architecture: it reads the steps of
 * the classes once and then answers for each node by a look-up, so the work does not grow with the
 * number of nodes times the number of steps.
 */
export function createReplicaShareCalculator(
  input: Pick<SimulationInput, "nodes" | "edges">,
  classes: readonly BalancedClassFlow[],
  options: AnalyticalOptions = {},
): (node: SimulationNode) => number[] | null {
  const nodesById = new Map(input.nodes.map((candidate) => [candidate.id, candidate]));
  // The balancer in front of each node: the first step, in the order of the classes, that runs on
  // the node and is reached through a balancer.
  const balancerOf = new Map<string, LoadBalancerNode>();
  for (const requestClass of classes) {
    for (const step of requestClass.tree) {
      const nodeId = requestClass.steps[step.index]?.nodeId;
      const balancerId = step.loadBalancerIds.at(-1);
      const balancer = balancerId === undefined ? undefined : nodesById.get(balancerId);
      if (nodeId !== undefined && balancer?.kind === "load-balancer" && !balancerOf.has(nodeId)) {
        balancerOf.set(nodeId, balancer);
      }
    }
  }
  const connectionWeights = new Map<string, readonly number[]>();
  for (const edge of input.edges) {
    connectionWeights.set(
      `${edge.sourceNodeId}>${edge.targetNodeId}`,
      edge.connection.replicaWeights ?? [],
    );
  }

  return (node) => {
    if ((node.kind !== "application-server" && node.kind !== "worker") || node.replicas < 2) {
      return null;
    }
    const balancer = balancerOf.get(node.id);
    if (balancer === undefined) {
      return null;
    }
    // The weights live on the connection from the balancer to the node, unless overridden.
    const stored = connectionWeights.get(`${balancer.id}>${node.id}`) ?? [];
    const given = options.replicaWeights?.[balancer.id] ?? stored;
    const weights = Array.from({ length: node.replicas }, (_, index) =>
      balancer.strategy === "weighted" ? (given[index] ?? 1) : 1,
    );
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    return weights.map((weight) => weight / total);
  };
}
