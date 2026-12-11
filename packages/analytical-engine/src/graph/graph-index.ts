import type { SimulationEdge, SimulationInput, SimulationNode } from "@scalelab/simulation-core";

/** How a request gets from one component to another through transparent load balancers. */
export interface Route {
  /** Load balancers the request crosses, in order. They are not steps of the path. */
  readonly loadBalancerIds: readonly string[];
  /** Network latency along the route, in milliseconds. */
  readonly latencyMs: number;
}

/** Lookups over the architecture graph, built once per analysis. */
export class GraphIndex {
  private readonly nodesById: ReadonlyMap<string, SimulationNode>;
  private readonly outgoingByNodeId: ReadonlyMap<string, readonly SimulationEdge[]>;

  constructor(input: Pick<SimulationInput, "nodes" | "edges">) {
    this.nodesById = new Map(input.nodes.map((node) => [node.id, node] as const));
    const outgoing = new Map<string, SimulationEdge[]>();
    for (const edge of input.edges) {
      outgoing.set(edge.sourceNodeId, [...(outgoing.get(edge.sourceNodeId) ?? []), edge]);
    }
    this.outgoingByNodeId = outgoing;
  }

  node(nodeId: string): SimulationNode | undefined {
    return this.nodesById.get(nodeId);
  }

  outgoing(nodeId: string): readonly SimulationEdge[] {
    return this.outgoingByNodeId.get(nodeId) ?? [];
  }

  /**
   * The shortest connection from one component to another that crosses nothing but load
   * balancers, or null when there is none. Load balancers are transparent: a request class
   * does not list them as steps, and they only add network latency.
   */
  findRoute(fromNodeId: string, toNodeId: string): Route | null {
    interface Visit {
      readonly nodeId: string;
      readonly loadBalancerIds: readonly string[];
      readonly latencyMs: number;
    }
    const visited = new Set<string>([fromNodeId]);
    let frontier: Visit[] = [{ nodeId: fromNodeId, loadBalancerIds: [], latencyMs: 0 }];

    while (frontier.length > 0) {
      const next: Visit[] = [];
      for (const visit of frontier) {
        for (const edge of this.outgoing(visit.nodeId)) {
          const latencyMs = visit.latencyMs + edge.connection.latencyMs;
          if (edge.targetNodeId === toNodeId) {
            return { loadBalancerIds: visit.loadBalancerIds, latencyMs };
          }
          const target = this.nodesById.get(edge.targetNodeId);
          if (target?.kind === "load-balancer" && !visited.has(target.id)) {
            visited.add(target.id);
            next.push({
              nodeId: target.id,
              loadBalancerIds: [...visit.loadBalancerIds, target.id],
              latencyMs,
            });
          }
        }
      }
      frontier = next;
    }
    return null;
  }
}
