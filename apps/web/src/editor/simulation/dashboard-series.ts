import type { HybridFrame, SimulationMode } from "@scalelab/hybrid-engine";

/** One line of a node's utilization, and whether its figures are simulated or estimated. */
export interface NodeUtilizationSeries {
  readonly nodeId: string;
  /** Mode of the node in the latest step: `discrete` figures are simulated, `fluid` ones estimated. */
  readonly mode: SimulationMode;
  /** Percent of the most loaded resource, per step. */
  readonly percent: readonly number[];
}

/** The aggregated figures the dashboard draws, one value per step of the run. */
export interface DashboardSeries {
  /** End of each step, in virtual seconds. */
  readonly timesSec: readonly number[];
  readonly offeredPerSecond: readonly number[];
  readonly completedPerSecond: readonly number[];
  readonly rejectedPerSecond: readonly number[];
  /** Mean latency of the requests answered in the step, or null when none was. */
  readonly latencyMs: readonly (number | null)[];
  readonly nodes: readonly NodeUtilizationSeries[];
}

/** Turns the steps the store keeps into the series of the dashboard. No event is involved. */
export function buildDashboardSeries(frames: readonly HybridFrame[]): DashboardSeries {
  const timesSec: number[] = [];
  const offeredPerSecond: number[] = [];
  const completedPerSecond: number[] = [];
  const rejectedPerSecond: number[] = [];
  const latencyMs: (number | null)[] = [];
  const nodeIds: string[] = [];
  for (const frame of frames) {
    for (const node of frame.nodes) {
      if (!nodeIds.includes(node.nodeId)) {
        nodeIds.push(node.nodeId);
      }
    }
  }
  const utilization = new Map<string, number[]>(nodeIds.map((id) => [id, []]));
  const modes = new Map<string, SimulationMode>();

  for (const frame of frames) {
    const seconds = Math.max((frame.endMs - frame.startMs) / 1000, Number.EPSILON);
    let completed = 0;
    let rejected = 0;
    let latencyWeighted = 0;
    for (const entry of frame.classes) {
      completed += entry.completed;
      rejected += entry.rejected;
      latencyWeighted += entry.meanLatencyMs * entry.completed;
    }
    timesSec.push(frame.endMs / 1000);
    offeredPerSecond.push(frame.ratePerSecond);
    completedPerSecond.push(completed / seconds);
    rejectedPerSecond.push(rejected / seconds);
    latencyMs.push(completed > 0 ? latencyWeighted / completed : null);
    for (const id of nodeIds) {
      const node = frame.nodes.find((entry) => entry.nodeId === id);
      utilization.get(id)?.push(node === undefined ? 0 : node.utilization * 100);
      if (node !== undefined) {
        modes.set(id, node.mode);
      }
    }
  }

  return {
    timesSec,
    offeredPerSecond,
    completedPerSecond,
    rejectedPerSecond,
    latencyMs,
    nodes: nodeIds.map((nodeId) => ({
      nodeId,
      mode: modes.get(nodeId) ?? "fluid",
      percent: utilization.get(nodeId) ?? [],
    })),
  };
}
