import { calculatePeakRate, type SimulationInput } from "@scalelab/simulation-core";
import type { GraphIndex } from "../graph";
import { buildCallTree, type CallTreeStep } from "./call-tree";

/** The flow reaching one step of a request class. */
export interface StepFlow {
  readonly index: number;
  readonly nodeId: string;
  /** Requests (or jobs) per second that reach the step. */
  readonly arrivalRatePerSecond: number;
  /** Probability that a request of the class gets as far as this step. */
  readonly reachProbability: number;
  /** Probability that the step runs given that its caller ran. */
  readonly probabilityGivenParent: number;
}

export interface ClassFlow {
  readonly requestClassId: string;
  readonly arrivalRatePerSecond: number;
  readonly tree: readonly CallTreeStep[];
  readonly steps: readonly StepFlow[];
}

export interface FlowResult {
  /** Requests per second the analysis is based on: the peak of the workload profile. */
  readonly operatingRatePerSecond: number;
  readonly classes: readonly ClassFlow[];
  /** Requests per second reaching each node, every class together. */
  readonly nodeArrivalRates: ReadonlyMap<string, number>;
  /** Requests per second crossing each load balancer, which sits on routes but is not a step. */
  readonly loadBalancerRates: ReadonlyMap<string, number>;
}

function addTo(map: Map<string, number>, key: string, amount: number): void {
  map.set(key, (map.get(key) ?? 0) + amount);
}

/**
 * Spreads the workload over the steps of every request class.
 *
 * Each class gets its share of the peak rate. A request reaches a step with the probability
 * that no earlier cache answered it: a cache hit ends the path, so the steps after a cache are
 * only reached on a miss. Steps behind a message queue are jobs; they receive one job per
 * published message, at the rate of the publishing step.
 *
 * @param hitRatios Cache hit ratio by node id. A cache without an entry never hits.
 */
export function propagateFlow(
  input: SimulationInput,
  graph: GraphIndex,
  hitRatios: ReadonlyMap<string, number>,
): FlowResult {
  const operatingRatePerSecond = calculatePeakRate(
    input.workload.profile,
    input.workload.durationMs,
  );
  const totalWeight = input.workload.classMix.reduce((sum, share) => sum + share.weight, 0);
  const clientNodeIds = input.nodes
    .filter((node) => node.kind === "traffic-generator")
    .map((node) => node.id);
  const nodeArrivalRates = new Map<string, number>();
  const loadBalancerRates = new Map<string, number>();

  const classes = input.requestClasses.map((requestClass): ClassFlow => {
    const share = input.workload.classMix.find((entry) => entry.requestClassId === requestClass.id);
    const classRate =
      share === undefined ? 0 : (operatingRatePerSecond * share.weight) / totalWeight;
    const tree = buildCallTree(requestClass.steps, graph, clientNodeIds);

    const reachProbabilities: number[] = [];
    let survival = 1;
    requestClass.steps.forEach((step) => {
      reachProbabilities.push(survival);
      if (graph.node(step.nodeId)?.kind === "cache") {
        survival *= 1 - (hitRatios.get(step.nodeId) ?? 0);
      }
    });

    const steps = requestClass.steps.map((step, index): StepFlow => {
      const reachProbability = reachProbabilities[index] ?? 0;
      const parentIndex = tree[index]?.parentIndex ?? null;
      const parentReach = parentIndex === null ? 1 : (reachProbabilities[parentIndex] ?? 1);
      const arrivalRatePerSecond = classRate * reachProbability;
      addTo(nodeArrivalRates, step.nodeId, arrivalRatePerSecond);
      for (const loadBalancerId of tree[index]?.loadBalancerIds ?? []) {
        addTo(loadBalancerRates, loadBalancerId, arrivalRatePerSecond);
      }
      return {
        index,
        nodeId: step.nodeId,
        arrivalRatePerSecond,
        reachProbability,
        probabilityGivenParent: parentReach === 0 ? 0 : reachProbability / parentReach,
      };
    });

    return { requestClassId: requestClass.id, arrivalRatePerSecond: classRate, tree, steps };
  });

  return { operatingRatePerSecond, classes, nodeArrivalRates, loadBalancerRates };
}
