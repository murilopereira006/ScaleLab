/**
 * The average of a quantity that changes at discrete instants, each value weighted by how long
 * it lasted. It is how a simulation measures utilization and queue length: a pool with 4 of 10
 * slots busy for 3 ms and 8 of 10 for 1 ms averages 5 busy slots.
 */
export class TimeWeightedAverage {
  private value: number;
  private lastChangeMs: number;
  private startMs: number;
  private areaMsUnits = 0;
  private peakValue: number;

  constructor(startMs = 0, initialValue = 0) {
    this.startMs = startMs;
    this.lastChangeMs = startMs;
    this.value = initialValue;
    this.peakValue = initialValue;
  }

  /** Forgets what happened before `timeMs`: the average and the peak start again from now. */
  reset(timeMs: number): void {
    this.startMs = timeMs;
    this.lastChangeMs = timeMs;
    this.areaMsUnits = 0;
    this.peakValue = this.value;
  }

  /** Records that the quantity became `value` at `timeMs`. */
  update(timeMs: number, value: number): void {
    this.areaMsUnits += this.value * (timeMs - this.lastChangeMs);
    this.lastChangeMs = timeMs;
    this.value = value;
    this.peakValue = Math.max(this.peakValue, value);
  }

  /** The average from the start up to `timeMs`, or the current value if no time has passed. */
  mean(timeMs: number): number {
    const elapsedMs = timeMs - this.startMs;
    if (elapsedMs <= 0) {
      return this.value;
    }
    return (this.areaMsUnits + this.value * (timeMs - this.lastChangeMs)) / elapsedMs;
  }

  get current(): number {
    return this.value;
  }

  get peak(): number {
    return this.peakValue;
  }
}
