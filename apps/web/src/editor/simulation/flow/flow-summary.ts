import type { HybridFrame } from "@scalelab/hybrid-engine";
import { classifyUtilization, type UtilizationStatus } from "@scalelab/simulation-core";
import type { FlowEdge, FlowNode } from "./flow-graph";

export interface NodeSummary {
  readonly id: string;
  readonly name: string;
  /** The component was added during the run: it is not in the project. */
  readonly addedLive: boolean;
  readonly down: boolean;
  readonly status: UtilizationStatus;
  readonly utilization: number;
  readonly queued: number;
  /** Whether the figures were simulated (discrete) or estimated (fluid). */
  readonly simulated: boolean;
  /** Where the node sends requests, and how many per second. */
  readonly sends: readonly { readonly name: string; readonly ratePerSecond: number }[];
}

export interface FlowSummary {
  readonly timeMs: number;
  readonly nodes: readonly NodeSummary[];
  readonly downCount: number;
  readonly saturatedCount: number;
}

/**
 * The state of the diagram as data, for a text that says what the canvas shows: every component
 * with its load and queue, where it sends requests, and which ones are down or saturated.
 */
export function summarizeFlow(
  nodes: readonly FlowNode[],
  edges: readonly FlowEdge[],
  frame: HybridFrame | undefined,
  flows: Readonly<Record<string, number>>,
  downNodeIds: readonly string[],
): FlowSummary {
  const summaries = nodes.map((node): NodeSummary => {
    const entry = frame?.nodes.find((candidate) => candidate.nodeId === node.id);
    const utilization = entry?.utilization ?? 0;
    return {
      id: node.id,
      name: node.name,
      addedLive: node.addedLive !== undefined,
      down: downNodeIds.includes(node.id),
      status: classifyUtilization(utilization),
      utilization,
      queued: entry?.queued ?? 0,
      simulated: entry?.mode === "discrete",
      sends: edges
        .filter((edge) => edge.from === node.id)
        .map((edge) => ({
          name: nodes.find((candidate) => candidate.id === edge.to)?.name ?? edge.to,
          ratePerSecond: flows[edge.id] ?? 0,
        })),
    };
  });
  return {
    timeMs: frame?.endMs ?? 0,
    nodes: summaries,
    downCount: summaries.filter((node) => node.down).length,
    saturatedCount: summaries.filter((node) => !node.down && node.status === "saturated").length,
  };
}
