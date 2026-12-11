import type { WorkloadProfile } from "@scalelab/domain";
import { buildRateSegments, integrateSegment, interpolateRate } from "./rate-segments";

/** Arrival rate in requests per second at a moment of the workload. Zero outside [0, duration). */
export function calculateRateAt(
  profile: WorkloadProfile,
  durationMs: number,
  timeMs: number,
): number {
  if (timeMs < 0 || timeMs >= durationMs) {
    return 0;
  }
  const piece = buildRateSegments(profile, durationMs).find(
    (candidate) => timeMs >= candidate.startMs && timeMs < candidate.endMs,
  );
  return piece === undefined ? 0 : interpolateRate(piece, timeMs);
}

/** Highest rate the profile reaches, in requests per second. */
export function calculatePeakRate(profile: WorkloadProfile, durationMs: number): number {
  return buildRateSegments(profile, durationMs).reduce(
    (peak, piece) => Math.max(peak, piece.startRate, piece.endRate),
    0,
  );
}

/** Expected number of requests over the whole workload. */
export function calculateExpectedRequests(profile: WorkloadProfile, durationMs: number): number {
  return buildRateSegments(profile, durationMs).reduce(
    (total, piece) => total + integrateSegment(piece),
    0,
  );
}

/** Average rate over the whole workload, in requests per second. */
export function calculateMeanRate(profile: WorkloadProfile, durationMs: number): number {
  return (calculateExpectedRequests(profile, durationMs) * 1000) / durationMs;
}
