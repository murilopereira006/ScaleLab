import type { HybridFrame } from "@scalelab/hybrid-engine";
import { classifyUtilization } from "@scalelab/simulation-core";
import type { Architecture } from "@scalelab/domain";
import type { NodeLive } from "../nodes/component-node.types";
import { edgeFlows } from "../simulation/flow/flow-graph";

/**
 * What the canvas shows of a run, from its latest step: the load of every component and the
 * requests per second along every connection. A component taken down is marked down whatever
 * its last figures were. A component that only sends traffic carries no load and shows none.
 *
 * The requests a step lost count as damage to the component that lost them. A component that turns
 * requests away counts its own; the ones that time out at the client are put on the bottleneck,
 * the most loaded saturated component, since its queue is where they waited.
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
  const bottleneckId = findBottleneck(architecture, frame, downNodeIds, carriesLoad);
  const stepLost = frame?.classes.reduce((sum, entry) => sum + entry.rejected, 0) ?? 0;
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
      rejected:
        node.id === bottleneckId
          ? Math.max(entry?.rejections ?? 0, stepLost)
          : (entry?.rejections ?? 0),
      step: frame?.index ?? 0,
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

/** The most loaded saturated component that carries load and is up, if one is saturated. */
function findBottleneck(
  architecture: Architecture,
  frame: HybridFrame | undefined,
  downNodeIds: readonly string[],
  carriesLoad: (componentType: ComponentTypeOf) => boolean,
): string | null {
  let bottleneck: { id: string; utilization: number } | null = null;
  for (const entry of frame?.nodes ?? []) {
    const node = architecture.nodes.find((candidate) => candidate.id === entry.nodeId);
    if (
      node === undefined ||
      !carriesLoad(node.componentType) ||
      downNodeIds.includes(node.id) ||
      classifyUtilization(entry.utilization) !== "saturated"
    ) {
      continue;
    }
    if (bottleneck === null || entry.utilization > bottleneck.utilization) {
      bottleneck = { id: node.id, utilization: entry.utilization };
    }
  }
  return bottleneck?.id ?? null;
}
