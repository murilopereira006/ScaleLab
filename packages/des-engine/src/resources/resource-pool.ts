import { ExecutionError } from "@scalelab/simulation-core";
import type { VirtualClock } from "../clock/virtual-clock";
import { TimeWeightedAverage } from "./time-weighted-average";

/**
 * A pool of identical units that calls take and give back: CPU cores, concurrency slots or
 * database connections. It only counts; who waits for a unit, and in what order, is the job of
 * the queue in front of it.
 */
export class ResourcePool {
  private busy = 0;
  private readonly usage: TimeWeightedAverage;
  private createdAtMs: number;
  private units: number;
  /** Unit-milliseconds of capacity since the pool was created or its stats reset. */
  private capacityArea = 0;
  private capacityChangedAtMs: number;
  /** When the pool stopped being part of the node (a replica taken away and drained), if it did. */
  private closedAtMs: number | null = null;

  constructor(
    capacity: number,
    private readonly clock: VirtualClock,
  ) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new ExecutionError(
        "INVALID_POOL_CAPACITY",
        `A resource pool needs a whole number of units, at least 1 (got ${String(capacity)}).`,
      );
    }
    this.units = capacity;
    this.createdAtMs = clock.now();
    this.capacityChangedAtMs = clock.now();
    this.usage = new TimeWeightedAverage(clock.now(), 0);
  }

  get capacity(): number {
    return this.units;
  }

  /**
   * Changes the number of units. Calls already holding one keep it, so after a cut the pool can
   * hold more than its capacity until enough are given back: it takes no new call until then.
   */
  resize(capacity: number): void {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new ExecutionError(
        "INVALID_POOL_CAPACITY",
        `A resource pool needs a whole number of units, at least 1 (got ${String(capacity)}).`,
      );
    }
    const now = this.clock.now();
    this.capacityArea += this.units * (now - this.capacityChangedAtMs);
    this.capacityChangedAtMs = now;
    this.units = capacity;
  }

  get isClosed(): boolean {
    return this.closedAtMs !== null;
  }

  /**
   * Ends the capacity of the pool: from now on it counts for nothing in the capacity of the node.
   * Used for a replica that was taken away and has nothing left to serve.
   */
  close(): void {
    if (this.closedAtMs === null) {
      this.resize(this.units);
      this.closedAtMs = this.clock.now();
    }
  }

  /**
   * Unit-milliseconds of capacity the pool had while it was part of the node, since it was created
   * or its stats reset: what its use is compared with.
   */
  capacityIntegralMs(): number {
    const end = this.closedAtMs ?? this.clock.now();
    return this.capacityArea + this.units * Math.max(0, end - this.capacityChangedAtMs);
  }

  /** Average number of units the pool had since it was created or its stats reset. */
  meanCapacity(): number {
    const now = this.clock.now();
    const elapsed = now - this.createdAtMs;
    return elapsed <= 0
      ? this.units
      : (this.capacityArea + this.units * (now - this.capacityChangedAtMs)) / elapsed;
  }

  get inUse(): number {
    return this.busy;
  }

  get available(): number {
    return Math.max(0, this.units - this.busy);
  }

  get peakInUse(): number {
    return this.usage.peak;
  }

  /** Starts measuring use again from now. */
  resetStats(): void {
    this.createdAtMs = this.clock.now();
    this.capacityArea = 0;
    this.capacityChangedAtMs = this.closedAtMs ?? this.clock.now();
    this.usage.reset(this.clock.now());
  }

  /** Takes one unit if there is one free. Returns whether it did. */
  tryAcquire(): boolean {
    if (this.busy >= this.units) {
      return false;
    }
    this.busy += 1;
    this.usage.update(this.clock.now(), this.busy);
    return true;
  }

  /**
   * Takes units whether or not they are free: the pool can then hold more than its capacity until
   * they are given back, like after a cut, and takes nothing new meanwhile. Used for work that
   * was already there before the pool began to be simulated.
   */
  hold(units: number): void {
    if (!Number.isInteger(units) || units < 1) {
      throw new ExecutionError(
        "INVALID_POOL_HOLD",
        `A pool can hold a whole number of units, at least 1 (got ${String(units)}).`,
      );
    }
    this.busy += units;
    this.usage.update(this.clock.now(), this.busy);
  }

  /** Gives one unit back. Releasing more than was taken is a bug in the caller. */
  release(): void {
    if (this.busy === 0) {
      throw new ExecutionError(
        "RESOURCE_RELEASED_TWICE",
        "A unit was released that no call was holding.",
      );
    }
    this.busy -= 1;
    this.usage.update(this.clock.now(), this.busy);
  }

  /** Average number of units in use since the pool was created, up to now. */
  meanInUse(): number {
    return this.usage.mean(this.clock.now());
  }

  /** Unit-milliseconds of use since the pool was created: the area under the number in use. */
  busyIntegralMs(): number {
    return this.meanInUse() * (this.clock.now() - this.createdAtMs);
  }

  /** Average share of the capacity in use, from 0 to 1. */
  utilization(): number {
    return this.meanInUse() / this.meanCapacity();
  }
}
