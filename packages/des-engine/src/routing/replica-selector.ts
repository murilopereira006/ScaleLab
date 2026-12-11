import { assertNever } from "@scalelab/simulation-core";

/** What a balancing strategy knows about a replica that may receive the next call. */
export interface ReplicaCandidate {
  readonly index: number;
  /** Relative share of the traffic the replica should get (equal weights by default). */
  readonly weight: number;
  /** Calls the replica has in progress, waiting calls included. */
  readonly load: number;
}

/**
 * A way of choosing which replica receives a call. Strategies are interchangeable: the balancer
 * hands over the replicas it may use and gets one back, or none when there is none to use.
 */
export interface ReplicaSelector {
  select(candidates: readonly ReplicaCandidate[]): number | undefined;
}

/** Every replica in turn, in the order of their numbers. */
export class RoundRobinSelector implements ReplicaSelector {
  private next = 0;

  constructor(private readonly size: number) {}

  select(candidates: readonly ReplicaCandidate[]): number | undefined {
    if (candidates.length === 0) {
      return undefined;
    }
    // The first replica at or after the turn that may be used, going around once.
    const chosen = candidates.find((candidate) => candidate.index >= this.next) ?? candidates[0];
    if (chosen === undefined) {
      return undefined;
    }
    this.next = (chosen.index + 1) % this.size;
    return chosen.index;
  }
}

/**
 * The replica with the fewest calls in progress. Ties go to the replica whose turn it is in a
 * round, so equal loads are shared out instead of always landing on the first replica.
 */
export class LeastConnectionsSelector implements ReplicaSelector {
  private next = 0;

  constructor(private readonly size: number) {}

  select(candidates: readonly ReplicaCandidate[]): number | undefined {
    if (candidates.length === 0) {
      return undefined;
    }
    const lowest = Math.min(...candidates.map((candidate) => candidate.load));
    const tied = candidates.filter((candidate) => candidate.load === lowest);
    const chosen = tied.find((candidate) => candidate.index >= this.next) ?? tied[0];
    if (chosen === undefined) {
      return undefined;
    }
    this.next = (chosen.index + 1) % this.size;
    return chosen.index;
  }
}

/**
 * Replicas in proportion to their weights, by smooth weighted round robin: each replica earns
 * its weight at every choice and pays the total when chosen. The shares are exact over a cycle
 * and the replicas of a heavy weight are spread out instead of coming one after the other.
 */
export class WeightedSelector implements ReplicaSelector {
  private readonly earned = new Map<number, number>();

  select(candidates: readonly ReplicaCandidate[]): number | undefined {
    let total = 0;
    let best: ReplicaCandidate | undefined;
    let bestEarned = Number.NEGATIVE_INFINITY;
    for (const candidate of candidates) {
      const earned = (this.earned.get(candidate.index) ?? 0) + candidate.weight;
      this.earned.set(candidate.index, earned);
      total += candidate.weight;
      if (earned > bestEarned) {
        best = candidate;
        bestEarned = earned;
      }
    }
    if (best === undefined) {
      return undefined;
    }
    this.earned.set(best.index, bestEarned - total);
    return best.index;
  }
}

/** The strategies of the load balancer component. */
export type BalancingStrategy = "round-robin" | "least-connections" | "weighted";

/** Strategies the engine models per replica; for the others the replicas stay one pool. */
export function isModeledStrategy(strategy: BalancingStrategy): boolean {
  switch (strategy) {
    case "round-robin":
    case "least-connections":
    case "weighted":
      return true;
    default:
      return assertNever(strategy);
  }
}

export function createReplicaSelector(strategy: BalancingStrategy, size: number): ReplicaSelector {
  switch (strategy) {
    case "round-robin":
      return new RoundRobinSelector(size);
    case "least-connections":
      return new LeastConnectionsSelector(size);
    case "weighted":
      return new WeightedSelector();
    default:
      return assertNever(strategy);
  }
}
