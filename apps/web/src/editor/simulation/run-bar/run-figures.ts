import type { HybridFrame } from "@scalelab/hybrid-engine";

/** The headline of a run so far, summed over the steps the page keeps. */
export interface RunFigures {
  /** Requests answered. */
  readonly served: number;
  /** Requests turned away, failed or timed out. */
  readonly lost: number;
  /** Share of the finished requests that were answered, or null before any finished. */
  readonly servedRate: number | null;
  /** Mean latency of the answered requests, weighted by how many each step answered. */
  readonly meanLatencyMs: number | null;
  /** Requests answered per second in the latest step. */
  readonly throughputPerSecond: number | null;
}

/** Served rate from which a run meets the high target, and below which it clearly does not. */
export const HIGH_SERVED_RATE = 0.999;
export const POOR_SERVED_RATE = 0.99;

export function computeRunFigures(frames: readonly HybridFrame[]): RunFigures {
  let served = 0;
  let lost = 0;
  let latencyWeighted = 0;
  for (const frame of frames) {
    for (const entry of frame.classes) {
      served += entry.completed;
      lost += entry.rejected;
      latencyWeighted += entry.meanLatencyMs * entry.completed;
    }
  }
  const finished = served + lost;
  const latest = frames.at(-1);
  const latestSeconds = latest === undefined ? 0 : (latest.endMs - latest.startMs) / 1000;
  const latestServed = latest?.classes.reduce((sum, entry) => sum + entry.completed, 0) ?? 0;

  return {
    served,
    lost,
    servedRate: finished > 0 ? served / finished : null,
    meanLatencyMs: served > 0 ? latencyWeighted / served : null,
    throughputPerSecond: latestSeconds > 0 ? latestServed / latestSeconds : null,
  };
}
