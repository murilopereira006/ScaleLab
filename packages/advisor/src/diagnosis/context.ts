/**
 * What the advisor looks at: facts about the architecture and about how it behaves under its
 * load, as plain data. The caller builds it from the estimate or the run it has; the rules only
 * read it, so they are deterministic and can be tested with a handful of numbers.
 */
export interface ResourceFact {
  readonly resource: string;
  /** Demand over capacity: above 1 the resource cannot keep up. */
  readonly utilization: number;
}

export interface NodeFacts {
  readonly id: string;
  readonly name: string;
  /** The component type: `application-server`, `sql-database`, `cache`... */
  readonly kind: string;
  readonly replicas: number | null;
  readonly hostId: string | null;
  readonly arrivalRatePerSecond: number;
  /** Utilization of the most loaded resource. */
  readonly utilization: number;
  readonly resources: readonly ResourceFact[];
  /** Share of calls the node turned away, from 0 to 1. */
  readonly rejectionRatio: number;
  /** What the node costs for the period, when known. */
  readonly cost: number | null;
}

export interface DatabaseFacts {
  readonly nodeId: string;
  /** Share of the queries that are reads (point or range), from 0 to 1. */
  readonly readShare: number;
  /** Mean time a call waits for a connection, in milliseconds. */
  readonly connectionWaitMs: number;
}

export interface AsyncPathFacts {
  readonly queueNodeId: string;
  readonly workerNodeId: string;
  /** False when jobs arrive faster than the workers finish them: the backlog grows. */
  readonly stable: boolean;
  /** Jobs per second published, and the most the workers can finish per second. */
  readonly publishedPerSecond: number;
  readonly capacityPerSecond: number;
}

export interface EdgeFacts {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly maxRetries: number;
  readonly retryBackoff: "none" | "fixed" | "exponential";
  readonly retryJitterRatio: number;
}

export interface DiagnosisContext {
  readonly nodes: readonly NodeFacts[];
  readonly databases: readonly DatabaseFacts[];
  readonly asyncPaths: readonly AsyncPathFacts[];
  readonly edges: readonly EdgeFacts[];
  /** Components that the scenario takes down at some point. */
  readonly failedNodeIds: readonly string[];
  /** Total cost of the period, when known. */
  readonly totalCost: number | null;
}

export function nodeOf(context: DiagnosisContext, nodeId: string): NodeFacts | undefined {
  return context.nodes.find((node) => node.id === nodeId);
}
