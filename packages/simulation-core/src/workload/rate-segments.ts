import { ExecutionError, type WorkloadProfile } from "@scalelab/domain";

const MILLISECONDS_PER_SECOND = 1000;
/** Bounds the work of building the schedule of a very fast burst profile. */
const MAX_RATE_SEGMENTS = 200_000;

/** A stretch of time in which the arrival rate moves linearly from one value to another. */
export interface RateSegment {
  readonly startMs: number;
  readonly endMs: number;
  readonly startRate: number;
  readonly endRate: number;
}

function segment(
  startMs: number,
  endMs: number,
  startRate: number,
  endRate = startRate,
): RateSegment {
  return { startMs, endMs, startRate, endRate };
}

/**
 * Splits a profile into stretches of constant or linearly changing rate (requests per second)
 * covering [0, durationMs]. Every other calculation about a profile is built on these.
 */
export function buildRateSegments(profile: WorkloadProfile, durationMs: number): RateSegment[] {
  switch (profile.kind) {
    case "constant":
      return [segment(0, durationMs, profile.requestsPerSecond)];
    case "ramp":
      return [segment(0, durationMs, profile.startRequestsPerSecond, profile.endRequestsPerSecond)];
    case "spike": {
      const spikeStart = Math.min(profile.spikeStartMs, durationMs);
      const spikeEnd = Math.min(profile.spikeStartMs + profile.spikeDurationMs, durationMs);
      return [
        segment(0, spikeStart, profile.baseRequestsPerSecond),
        segment(spikeStart, spikeEnd, profile.peakRequestsPerSecond),
        segment(spikeEnd, durationMs, profile.baseRequestsPerSecond),
      ].filter((candidate) => candidate.endMs > candidate.startMs);
    }
    case "burst": {
      const periods = Math.ceil(durationMs / profile.burstPeriodMs);
      if (periods * 2 > MAX_RATE_SEGMENTS) {
        throw new ExecutionError(
          "TOO_MANY_RATE_SEGMENTS",
          `The burst period of ${profile.burstPeriodMs} ms over ${durationMs} ms needs more than ${MAX_RATE_SEGMENTS} segments`,
        );
      }
      const segments: RateSegment[] = [];
      for (let period = 0; period < periods; period += 1) {
        const periodStart = period * profile.burstPeriodMs;
        const burstEnd = Math.min(periodStart + profile.burstDurationMs, durationMs);
        const periodEnd = Math.min(periodStart + profile.burstPeriodMs, durationMs);
        segments.push(segment(periodStart, burstEnd, profile.burstRequestsPerSecond));
        if (periodEnd > burstEnd) {
          segments.push(segment(burstEnd, periodEnd, profile.baseRequestsPerSecond));
        }
      }
      return segments.filter((candidate) => candidate.endMs > candidate.startMs);
    }
  }
}

/** Expected number of requests in a segment. */
export function integrateSegment(piece: RateSegment): number {
  const averageRate = (piece.startRate + piece.endRate) / 2;
  return (averageRate * (piece.endMs - piece.startMs)) / MILLISECONDS_PER_SECOND;
}

export function interpolateRate(piece: RateSegment, timeMs: number): number {
  const length = piece.endMs - piece.startMs;
  if (length === 0) {
    return piece.startRate;
  }
  const fraction = (timeMs - piece.startMs) / length;
  return piece.startRate + (piece.endRate - piece.startRate) * fraction;
}
