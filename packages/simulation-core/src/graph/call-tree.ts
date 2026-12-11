import type { EdgeConnection } from "@scalelab/domain";
import type { GraphIndex } from "./graph-index";

/** The part of a request step that decides who calls whom. */
interface StepReference {
  readonly nodeId: string;
}

/** One step of a request class and its place in who-calls-whom. */
export interface CallTreeStep {
  readonly index: number;
  readonly nodeId: string;
  /** The step that calls this one: the nearest earlier step with a connection to it. */
  readonly parentIndex: number | null;
  /**
   * True when the call crosses a message queue: the work happens later, as a job of its own,
   * and the caller does not wait for it.
   */
  readonly isAsynchronous: boolean;
  /** Network latency of the call from its parent, in milliseconds. */
  readonly routeLatencyMs: number;
  /** Load balancers crossed on the way from the parent (or from the client for the first step). */
  readonly loadBalancerIds: readonly string[];
  /** The connection the caller uses for this call, or null when no route was found. */
  readonly connection: EdgeConnection | null;
}

/**
 * Works out which step calls which. A step is called by the nearest earlier step whose
 * component is connected to it, which covers both a straight chain and cache-aside, where the
 * application server calls the cache and then the database.
 */
export function buildCallTree(
  steps: readonly StepReference[],
  graph: GraphIndex,
  clientNodeIds: readonly string[],
): CallTreeStep[] {
  return steps.map((step, index) => {
    for (let candidate = index - 1; candidate >= 0; candidate -= 1) {
      const caller = steps[candidate];
      const route = caller === undefined ? null : graph.findRoute(caller.nodeId, step.nodeId);
      if (caller !== undefined && route !== null) {
        return {
          index,
          nodeId: step.nodeId,
          parentIndex: candidate,
          isAsynchronous: graph.node(caller.nodeId)?.kind === "message-queue",
          routeLatencyMs: route.latencyMs,
          loadBalancerIds: route.loadBalancerIds,
          connection: route.connection,
        };
      }
    }
    for (const clientNodeId of clientNodeIds) {
      const route = graph.findRoute(clientNodeId, step.nodeId);
      if (route !== null) {
        return {
          index,
          nodeId: step.nodeId,
          parentIndex: null,
          isAsynchronous: false,
          routeLatencyMs: route.latencyMs,
          loadBalancerIds: route.loadBalancerIds,
          connection: route.connection,
        };
      }
    }
    return {
      index,
      nodeId: step.nodeId,
      parentIndex: null,
      isAsynchronous: false,
      routeLatencyMs: 0,
      loadBalancerIds: [],
      connection: null,
    };
  });
}
