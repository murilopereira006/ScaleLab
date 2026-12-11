/** Relative accuracy of the percentiles: a reported value is within this share of the real one. */
const RELATIVE_ACCURACY = 0.01;
const GAMMA = (1 + RELATIVE_ACCURACY) / (1 - RELATIVE_ACCURACY);
const LOG_GAMMA = Math.log(GAMMA);

/**
 * Latencies of a run, kept in logarithmic buckets so that memory does not grow with the number
 * of requests while percentiles stay within 1% of the exact value (the idea of DDSketch).
 * The count, mean, minimum and maximum are exact.
 */
export class LatencyHistogram {
  private readonly buckets = new Map<number, number>();
  private zeroCount = 0;
  private total = 0;
  private sum = 0;
  private smallest = Number.POSITIVE_INFINITY;
  private largest = 0;

  get count(): number {
    return this.total;
  }

  get min(): number {
    return this.total === 0 ? 0 : this.smallest;
  }

  get max(): number {
    return this.largest;
  }

  mean(): number {
    return this.total === 0 ? 0 : this.sum / this.total;
  }

  record(valueMs: number): void {
    if (!Number.isFinite(valueMs) || valueMs < 0) {
      throw new RangeError(`A latency must be a finite, non-negative number (got ${valueMs}).`);
    }
    this.total += 1;
    this.sum += valueMs;
    this.smallest = Math.min(this.smallest, valueMs);
    this.largest = Math.max(this.largest, valueMs);
    if (valueMs === 0) {
      this.zeroCount += 1;
      return;
    }
    const bucket = Math.ceil(Math.log(valueMs) / LOG_GAMMA);
    this.buckets.set(bucket, (this.buckets.get(bucket) ?? 0) + 1);
  }

  /** The latency below which a share `quantile` (0 to 1) of the requests fall. */
  percentile(quantile: number): number {
    if (this.total === 0) {
      return 0;
    }
    const rank = Math.min(this.total - 1, Math.max(0, Math.ceil(quantile * this.total) - 1));
    if (rank < this.zeroCount) {
      return 0;
    }
    let seen = this.zeroCount;
    for (const bucket of [...this.buckets.keys()].sort((a, b) => a - b)) {
      seen += this.buckets.get(bucket) ?? 0;
      if (rank < seen) {
        const representative = (2 * GAMMA ** bucket) / (GAMMA + 1);
        return Math.min(this.largest, Math.max(this.smallest, representative));
      }
    }
    return this.largest;
  }
}
