import type { HybridFrame } from "@scalelab/hybrid-engine";
import { classifyUtilization } from "@scalelab/simulation-core";
import type { Architecture } from "@scalelab/domain";
import type { NodeLive } from "../nodes/component-node.types";
import { edgeFlows } from "../simulation/flow/flow-graph";

/**
 * What the canvas shows of a run, from its latest step: the load of every component and the
 * requests per second along every connection. A component taken down is marked down whatever
 * its last figures were. A component that only sends traffic carries no load and shows none.
 */
type ComponentTypeOf = Architecture["nodes"][number]["componentType"];

export interface LiveRun {
  readonly nodes: ReadonlyMap<string, NodeLive>;
  readonly edgeRatesPerSecond: Readonly<Record<string, number>>;
}

export function readLiveRun(
  architecture: Architecture,
  frame: HybridFrame | undefined,
  downNodeIds: readonly string[],
  carriesLoad: (componentType: ComponentTypeOf) => boolean,
): LiveRun {
  const nodes = new Map<string, NodeLive>();
  for (const node of architecture.nodes) {
    if (!carriesLoad(node.componentType)) {
      continue;
    }
    const entry = frame?.nodes.find((candidate) => candidate.nodeId === node.id);
    const isDown = downNodeIds.includes(node.id);
    if (entry === undefined && !isDown) {
      continue;
    }
    const utilization = entry?.utilization ?? 0;
    nodes.set(node.id, {
      utilization,
      status: classifyUtilization(utilization),
      queued: entry?.queued ?? 0,
      isDown,
    });
  }
  const edgeRatesPerSecond = edgeFlows(
    frame,
    architecture.edges.map((edge) => ({
      id: edge.id,
      from: edge.sourceNodeId,
      to: edge.targetNodeId,
    })),
  );
  return { nodes, edgeRatesPerSecond };
}
