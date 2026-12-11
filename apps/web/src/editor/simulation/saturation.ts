import type { HybridFrame, SimulationMode } from "@scalelab/hybrid-engine";
import { classifyUtilization, type UtilizationStatus } from "@scalelab/simulation-core";

/** What the heatmap shows for one node in the latest step. */
export interface SaturationCell {
  readonly nodeId: string;
  readonly mode: SimulationMode;
  /** Utilization of the most loaded resource, as a ratio (1 is 100%). */
  readonly utilization: number;
  readonly status: UtilizationStatus;
  /** The node is down: it answers nothing, whatever its utilization says. */
  readonly down: boolean;
  /** Calls waiting for a slot or a connection at the end of the step. */
  readonly queued: number;
  /** Calls turned away per virtual second in the step. */
  readonly rejectionsPerSecond: number;
}

/** Utilization and queue of every node in a step, with the same thresholds as the analysis. */
export function buildSaturationCells(
  frame: HybridFrame,
  downNodeIds: readonly string[] = [],
): readonly SaturationCell[] {
  const seconds = Math.max((frame.endMs - frame.startMs) / 1000, Number.EPSILON);
  return frame.nodes.map((node) => ({
    nodeId: node.nodeId,
    mode: node.mode,
    utilization: node.utilization,
    status: classifyUtilization(node.utilization),
    down: downNodeIds.includes(node.nodeId),
    queued: node.queued,
    rejectionsPerSecond: node.rejections / seconds,
  }));
}

/** A symbol for each status, so that color is never the only sign: the text says it too. */
export const STATUS_SYMBOL: Readonly<Record<UtilizationStatus, string>> = {
  idle: "○",
  ok: "✓",
  high: "▲",
  saturated: "✖",
};

/** How many marks the queue bar of a tile can show. */
export const QUEUE_MARKS = 10;

/** The marks of a queue bar: one per call up to the limit, then a plus. */
export function queueBar(queued: number): string {
  const calls = Math.round(queued);
  if (calls <= 0) {
    return "";
  }
  return "▮".repeat(Math.min(calls, QUEUE_MARKS)) + (calls > QUEUE_MARKS ? "+" : "");
}
