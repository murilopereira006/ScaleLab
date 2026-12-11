const WINDOW_MS = 1000;
/** Shortest span a rate is estimated over, so a handful of lookups at the start do not spike it. */
const MIN_SPAN_MS = 500;
const MILLISECONDS_PER_SECOND = 1000;

/**
 * Lookups per second reaching a cache, estimated from the lookups seen in the current and the
 * previous one-second window. It follows a changing workload with a delay of about a second.
 */
export class LookupRateEstimator {
  private windowStartMs = 0;
  private current = 0;
  private previous = 0;
  private previousSpanMs = 0;

  record(nowMs: number): void {
    this.roll(nowMs);
    this.current += 1;
  }

  perSecond(nowMs: number): number {
    this.roll(nowMs);
    const spanMs = Math.max(MIN_SPAN_MS, nowMs - this.windowStartMs + this.previousSpanMs);
    return ((this.current + this.previous) / spanMs) * MILLISECONDS_PER_SECOND;
  }

  private roll(nowMs: number): void {
    if (nowMs - this.windowStartMs < WINDOW_MS) {
      return;
    }
    const windowsPassed = Math.floor((nowMs - this.windowStartMs) / WINDOW_MS);
    // After a silent window the previous one is empty: only the last window counts.
    this.previous = windowsPassed === 1 ? this.current : 0;
    this.previousSpanMs = WINDOW_MS;
    this.current = 0;
    this.windowStartMs += windowsPassed * WINDOW_MS;
  }
}
