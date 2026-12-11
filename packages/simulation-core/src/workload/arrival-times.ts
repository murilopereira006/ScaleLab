import { ExecutionError, type ArrivalModel, type WorkloadProfile } from "@scalelab/domain";
import type { RandomStream } from "../random";
import {
  buildRateSegments,
  integrateSegment,
  interpolateRate,
  type RateSegment,
} from "./rate-segments";

const MILLISECONDS_PER_SECOND = 1000;
/** Default bound on the number of arrivals a single schedule may contain. */
export const DEFAULT_MAX_ARRIVALS = 10_000_000;

export interface ArrivalOptions {
  readonly profile: WorkloadProfile;
  readonly durationMs: number;
  readonly model: ArrivalModel;
  /** The stream of the arrival source. Only the Poisson model draws from it. */
  readonly stream: RandomStream;
  readonly maxArrivals?: number;
}

function failTooManyArrivals(maxArrivals: number): never {
  throw new ExecutionError(
    "ARRIVAL_BUDGET_EXCEEDED",
    `The workload produces more than ${maxArrivals} arrivals`,
  );
}

function findSegmentIndex(segments: readonly RateSegment[], timeMs: number): number {
  let low = 0;
  let high = segments.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    const candidate = segments[middle];
    if (candidate !== undefined && candidate.endMs <= timeMs) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}

/** Poisson process with a changing rate, by thinning: draw at the peak rate, keep with probability rate/peak. */
function generatePoissonArrivals(
  segments: readonly RateSegment[],
  options: ArrivalOptions,
  maxArrivals: number,
): number[] {
  const peakRate = segments.reduce(
    (peak, piece) => Math.max(peak, piece.startRate, piece.endRate),
    0,
  );
  if (peakRate === 0) {
    return [];
  }
  const peakRatePerMs = peakRate / MILLISECONDS_PER_SECOND;
  const arrivals: number[] = [];
  let timeMs = 0;
  for (;;) {
    timeMs += options.stream.nextExponential(peakRatePerMs);
    if (timeMs >= options.durationMs) {
      return arrivals;
    }
    const piece = segments[findSegmentIndex(segments, timeMs)];
    if (
      piece !== undefined &&
      options.stream.nextFloat() * peakRate < interpolateRate(piece, timeMs)
    ) {
      if (arrivals.length >= maxArrivals) {
        failTooManyArrivals(maxArrivals);
      }
      arrivals.push(timeMs);
    }
  }
}

/** Evenly spaced in expected-request terms: the k-th arrival happens when k requests were expected. */
function generateDeterministicArrivals(
  segments: readonly RateSegment[],
  maxArrivals: number,
): number[] {
  const arrivals: number[] = [];
  let cumulativeBefore = 0;
  for (const piece of segments) {
    const expectedInPiece = integrateSegment(piece);
    const cumulativeAfter = cumulativeBefore + expectedInPiece;
    let next = Math.floor(cumulativeBefore) + 1;
    while (next <= cumulativeAfter) {
      if (arrivals.length >= maxArrivals) {
        failTooManyArrivals(maxArrivals);
      }
      arrivals.push(solveArrivalTime(piece, next - cumulativeBefore));
      next += 1;
    }
    cumulativeBefore = cumulativeAfter;
  }
  return arrivals;
}

/** Time within a segment at which `requests` requests have been expected since its start. */
function solveArrivalTime(piece: RateSegment, requests: number): number {
  const lengthMs = piece.endMs - piece.startMs;
  const slopePerMs = (piece.endRate - piece.startRate) / lengthMs / MILLISECONDS_PER_SECOND;
  const startRatePerMs = piece.startRate / MILLISECONDS_PER_SECOND;
  if (Math.abs(slopePerMs) < 1e-18) {
    return piece.startMs + requests / startRatePerMs;
  }
  // requests = startRate * t + slope * t^2 / 2, solved for the positive root.
  const discriminant = startRatePerMs ** 2 + 2 * slopePerMs * requests;
  const elapsed = (-startRatePerMs + Math.sqrt(Math.max(0, discriminant))) / slopePerMs;
  return piece.startMs + Math.min(Math.max(elapsed, 0), lengthMs);
}

/**
 * Times, in milliseconds from the start and in ascending order, at which requests arrive.
 *
 * @throws ExecutionError when the schedule would exceed `maxArrivals`.
 */
export function generateArrivalTimes(options: ArrivalOptions): number[] {
  const maxArrivals = options.maxArrivals ?? DEFAULT_MAX_ARRIVALS;
  const segments = buildRateSegments(options.profile, options.durationMs);
  return options.model === "poisson"
    ? generatePoissonArrivals(segments, options, maxArrivals)
    : generateDeterministicArrivals(segments, maxArrivals);
}
