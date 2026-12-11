import {
  ExecutionError,
  buildRateSegments,
  type RateSegment,
  type SimulationInput,
} from "@scalelab/simulation-core";

/** The requests of one class that arrive during one time window, as a count and not one by one. */
export interface ClassBatch {
  readonly classIndex: number;
  readonly requestClassId: string;
  /** Expected number of requests: a real number, because it is an average, not a sample. */
  readonly requests: number;
}

/** Everything that arrives during one time window, aggregated. */
export interface TrafficBatch {
  readonly index: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly classes: readonly ClassBatch[];
  readonly totalRequests: number;
}

/** Largest number of windows a run may be cut into. */
export const MAX_BATCHES = 10_000_000;

function rateAt(piece: RateSegment, timeMs: number): number {
  const length = piece.endMs - piece.startMs;
  return length === 0
    ? piece.startRate
    : piece.startRate + ((piece.endRate - piece.startRate) * (timeMs - piece.startMs)) / length;
}

/** Requests expected between two moments: the area under the rate, which is linear in each piece. */
export function expectedRequestsBetween(
  segments: readonly RateSegment[],
  fromMs: number,
  toMs: number,
): number {
  let total = 0;
  for (const piece of segments) {
    const start = Math.max(piece.startMs, fromMs);
    const end = Math.min(piece.endMs, toMs);
    if (end > start) {
      total += ((rateAt(piece, start) + rateAt(piece, end)) / 2) * ((end - start) / 1000);
    }
  }
  return total;
}

/**
 * Cuts the workload into windows of `stepMs` and says how many requests of each class each window
 * brings. Nodes that are far from saturation do not need the requests one by one: they are
 * simulated from these counts.
 */
export function createTrafficBatches(input: SimulationInput, stepMs: number): TrafficBatch[] {
  if (!(stepMs > 0) || !Number.isFinite(stepMs)) {
    throw new ExecutionError(
      "INVALID_STEP",
      `The time step must be a positive number of milliseconds (got ${String(stepMs)}).`,
    );
  }
  const { workload } = input;
  const count = Math.ceil(workload.durationMs / stepMs);
  if (count > MAX_BATCHES) {
    throw new ExecutionError(
      "TOO_MANY_BATCHES",
      `The run would have ${String(count)} windows, more than the limit of ${String(MAX_BATCHES)}.`,
    );
  }
  const segments = buildRateSegments(workload.profile, workload.durationMs);
  const totalWeight = workload.classMix.reduce((sum, share) => sum + share.weight, 0);
  const shares = workload.classMix.flatMap((share) => {
    const classIndex = input.requestClasses.findIndex(
      (requestClass) => requestClass.id === share.requestClassId,
    );
    return classIndex < 0
      ? []
      : [{ classIndex, requestClassId: share.requestClassId, share: share.weight / totalWeight }];
  });

  return Array.from({ length: count }, (_, index): TrafficBatch => {
    const startMs = index * stepMs;
    const endMs = Math.min(workload.durationMs, startMs + stepMs);
    const requests = expectedRequestsBetween(segments, startMs, endMs);
    const classes = shares.map((entry) => ({
      classIndex: entry.classIndex,
      requestClassId: entry.requestClassId,
      requests: requests * entry.share,
    }));
    return { index, startMs, endMs, classes, totalRequests: requests };
  });
}
