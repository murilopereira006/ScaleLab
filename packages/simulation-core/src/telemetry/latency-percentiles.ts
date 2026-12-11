import type { LatencyHistogramData } from "./latency-histogram";

export interface LatencyPercentiles {
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly p99Ms: number;
}

/**
 * The latency below which a share `quantile` (0 to 1) of the requests fall, estimated from the
 * counts in the fixed buckets: the position inside the bucket is interpolated linearly. The
 * estimate is always inside the bucket that holds the real value, so it is off by less than the
 * width of that bucket, and it is never below the smallest latency or above the largest.
 */
export function calculateLatencyPercentile(
  histogram: LatencyHistogramData,
  quantile: number,
): number {
  if (!(quantile >= 0 && quantile <= 1)) {
    throw new RangeError(`The quantile must be between 0 and 1 (got ${quantile}).`);
  }
  if (histogram.count === 0) {
    return 0;
  }
  const target = quantile * histogram.count;
  let before = 0;
  for (const [index, count] of histogram.counts.entries()) {
    if (count > 0 && before + count >= target) {
      const lower = index === 0 ? 0 : (histogram.boundsMs[index - 1] ?? 0);
      const upper = histogram.boundsMs[index] ?? histogram.maxMs;
      const low = Math.max(lower, histogram.minMs);
      const high = Math.min(upper, histogram.maxMs);
      const position = count === 0 ? 0 : (target - before) / count;
      return Math.min(histogram.maxMs, Math.max(histogram.minMs, low + (high - low) * position));
    }
    before += count;
  }
  return histogram.maxMs;
}

/** p50, p95 and p99 of a histogram. */
export function calculateLatencyPercentiles(histogram: LatencyHistogramData): LatencyPercentiles {
  return {
    p50Ms: calculateLatencyPercentile(histogram, 0.5),
    p95Ms: calculateLatencyPercentile(histogram, 0.95),
    p99Ms: calculateLatencyPercentile(histogram, 0.99),
  };
}
