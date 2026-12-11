import { ExecutionError } from "@scalelab/simulation-core";
import type { VirtualClock } from "../clock/virtual-clock";
import { EventQueue } from "../events/event-queue";
import { TimeWeightedAverage } from "../resources/time-weighted-average";

/** How the pool asks its owner to wake it up, so the pool does not need to know the scheduler. */
export interface ProcessorSharingHooks {
  /** Asks to be woken after `delayMs`; returns something `cancelWakeUp` accepts. */
  readonly scheduleWakeUp: (delayMs: number) => number;
  readonly cancelWakeUp: (token: number) => void;
  /** A task finished all its work. */
  readonly onComplete: (taskId: number) => void;
}

/** Relative tolerance when deciding that two tasks finish at the same virtual instant. */
const TIE_TOLERANCE = 1e-9;

/**
 * A resource shared by processor sharing (ADR 0010): while `n` tasks run, each one advances at
 * `min(1, capacity / n)` of its full speed. The pool keeps a virtual time that advances at that
 * rate, so a task finishes at a fixed virtual instant whatever happens to the others, and only
 * the next completion needs an event.
 */
export class ProcessorSharingPool {
  private virtualTime = 0;
  private lastUpdateMs: number;
  private rate = 1;
  private readonly finishOrder = new EventQueue<number>();
  private readonly finishTimeByTask = new Map<number, number>();
  private wakeUp: number | null = null;
  private readonly runningOverTime: TimeWeightedAverage;
  private readonly busyOverTime: TimeWeightedAverage;

  constructor(
    readonly capacity: number,
    private readonly clock: VirtualClock,
    private readonly hooks: ProcessorSharingHooks,
  ) {
    if (!(capacity > 0) || !Number.isFinite(capacity)) {
      throw new ExecutionError(
        "INVALID_POOL_CAPACITY",
        `A shared resource needs a positive, finite capacity (got ${String(capacity)}).`,
      );
    }
    this.lastUpdateMs = clock.now();
    this.runningOverTime = new TimeWeightedAverage(clock.now(), 0);
    this.busyOverTime = new TimeWeightedAverage(clock.now(), 0);
  }

  /** Tasks being worked on right now. */
  get running(): number {
    return this.finishTimeByTask.size;
  }

  get peakRunning(): number {
    return this.runningOverTime.peak;
  }

  /** Average number of tasks running, which passes the capacity when the resource is contended. */
  meanRunning(): number {
    return this.runningOverTime.mean(this.clock.now());
  }

  /** Starts measuring use again from now. */
  resetStats(): void {
    this.runningOverTime.reset(this.clock.now());
    this.busyOverTime.reset(this.clock.now());
  }

  /** Average share of the capacity in use: 1 when there is always at least a full load. */
  utilization(): number {
    return this.busyOverTime.mean(this.clock.now());
  }

  /**
   * Starts a task that needs `workMs` of the resource at full speed. With the pool contended it
   * takes longer.
   */
  start(taskId: number, workMs: number): void {
    if (this.finishTimeByTask.has(taskId)) {
      throw new ExecutionError("DUPLICATE_TASK", `Task ${String(taskId)} is already running.`);
    }
    this.advance();
    const finish = this.virtualTime + workMs;
    this.finishTimeByTask.set(taskId, finish);
    this.finishOrder.push({ timeMs: finish, priority: 0, payload: taskId });
    this.changed();
  }

  /** Stops a task before it finishes. Returns whether it was running. */
  cancel(taskId: number): boolean {
    if (!this.finishTimeByTask.has(taskId)) {
      return false;
    }
    this.advance();
    this.finishTimeByTask.delete(taskId);
    this.changed();
    return true;
  }

  /** The owner calls this when the wake-up it was asked for happens. */
  wake(): void {
    this.wakeUp = null;
    this.advance();
    const finished: number[] = [];
    for (
      let entry = this.finishOrder.peek();
      entry !== undefined;
      entry = this.finishOrder.peek()
    ) {
      const expected = this.finishTimeByTask.get(entry.payload);
      if (expected !== entry.timeMs) {
        // A task that was cancelled: its place in the order is no longer valid.
        this.finishOrder.pop();
        continue;
      }
      if (entry.timeMs > this.virtualTime + TIE_TOLERANCE * (1 + Math.abs(this.virtualTime))) {
        break;
      }
      this.finishOrder.pop();
      this.finishTimeByTask.delete(entry.payload);
      finished.push(entry.payload);
    }
    this.changed();
    for (const taskId of finished) {
      this.hooks.onComplete(taskId);
    }
  }

  /** Brings the virtual time up to the present, at the rate that held until now. */
  private advance(): void {
    const now = this.clock.now();
    this.virtualTime += (now - this.lastUpdateMs) * this.rate;
    this.lastUpdateMs = now;
  }

  /** The set of tasks changed: new rate, new count, and the wake-up for the next finish. */
  private changed(): void {
    const running = this.finishTimeByTask.size;
    this.rate = running === 0 ? 1 : Math.min(1, this.capacity / running);
    this.runningOverTime.update(this.clock.now(), running);
    this.busyOverTime.update(this.clock.now(), Math.min(1, running / this.capacity));
    if (this.wakeUp !== null) {
      this.hooks.cancelWakeUp(this.wakeUp);
      this.wakeUp = null;
    }
    for (
      let entry = this.finishOrder.peek();
      entry !== undefined;
      entry = this.finishOrder.peek()
    ) {
      if (this.finishTimeByTask.get(entry.payload) !== entry.timeMs) {
        this.finishOrder.pop();
        continue;
      }
      const delayMs = Math.max(0, (entry.timeMs - this.virtualTime) / this.rate);
      this.wakeUp = this.hooks.scheduleWakeUp(delayMs);
      return;
    }
  }
}
