/**
 * Upper bounds, in milliseconds, of the buckets that latencies are counted in, roughly 1-2-5 per
 * decade from 1 ms to 60 s. The last bucket takes everything above the last bound. The bounds
 * are fixed so that histograms of different runs, nodes and moments can be compared and added.
 */
export const DEFAULT_LATENCY_BOUNDS_MS: readonly number[] = [
  1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 30_000, 60_000,
];

/** A histogram as plain data: it can cross a worker boundary and be written out. */
export interface LatencyHistogramData {
  /** Upper bound of each bucket except the last, which is open. */
  readonly boundsMs: readonly number[];
  /** Latencies counted in each bucket: one more than there are bounds. */
  readonly counts: readonly number[];
  readonly count: number;
  readonly sumMs: number;
  readonly minMs: number;
  readonly maxMs: number;
}

/**
 * Counts latencies in buckets with fixed bounds. A latency goes in the first bucket whose bound
 * is not below it, so the bucket of bound 10 holds the latencies up to and including 10 ms.
 */
export class FixedBucketHistogram {
  private readonly counts: number[];
  private total = 0;
  private sum = 0;
  private smallest = Number.POSITIVE_INFINITY;
  private largest = 0;

  constructor(readonly boundsMs: readonly number[] = DEFAULT_LATENCY_BOUNDS_MS) {
    if (
      boundsMs.length === 0 ||
      boundsMs.some(
        (bound, index) =>
          !(bound > 0) ||
          !Number.isFinite(bound) ||
          (index > 0 && bound <= (boundsMs[index - 1] ?? 0)),
      )
    ) {
      throw new RangeError("The bounds must be positive, finite and strictly increasing.");
    }
    this.counts = new Array<number>(boundsMs.length + 1).fill(0);
  }

  get count(): number {
    return this.total;
  }

  record(valueMs: number): void {
    if (!Number.isFinite(valueMs) || valueMs < 0) {
      throw new RangeError(`A latency must be a finite, non-negative number (got ${valueMs}).`);
    }
    // The first bound that is not below the value; past the last one is the open bucket.
    let index = 0;
    while (index < this.boundsMs.length && valueMs > (this.boundsMs[index] ?? Infinity)) {
      index += 1;
    }
    this.counts[index] = (this.counts[index] ?? 0) + 1;
    this.total += 1;
    this.sum += valueMs;
    this.smallest = Math.min(this.smallest, valueMs);
    this.largest = Math.max(this.largest, valueMs);
  }

  /** Adds another histogram with the same bounds. */
  merge(other: LatencyHistogramData): void {
    if (
      other.boundsMs.length !== this.boundsMs.length ||
      other.boundsMs.some((bound, index) => bound !== this.boundsMs[index])
    ) {
      throw new RangeError("Histograms can only be added when their bounds are the same.");
    }
    other.counts.forEach((count, index) => {
      this.counts[index] = (this.counts[index] ?? 0) + count;
    });
    this.total += other.count;
    this.sum += other.sumMs;
    if (other.count > 0) {
      this.smallest = Math.min(this.smallest, other.minMs);
      this.largest = Math.max(this.largest, other.maxMs);
    }
  }

  data(): LatencyHistogramData {
    return {
      boundsMs: this.boundsMs,
      counts: [...this.counts],
      count: this.total,
      sumMs: this.sum,
      minMs: this.total === 0 ? 0 : this.smallest,
      maxMs: this.largest,
    };
  }
}
