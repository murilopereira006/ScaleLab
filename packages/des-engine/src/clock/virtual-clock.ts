import { ExecutionError } from "@scalelab/simulation-core";

/**
 * The simulation's own time, in milliseconds since the start of the run.
 *
 * The clock never reads the wall clock: it only moves when the scheduler hands it the time of
 * the next event, so a run takes the same virtual time however fast (or slowly) it is played
 * back. It is monotonic: time cannot be moved into the past.
 */
export class VirtualClock {
  private currentMs: number;

  constructor(startMs = 0) {
    assertValidTime(startMs, "start time");
    this.currentMs = startMs;
  }

  /** The current virtual time, in milliseconds. */
  now(): number {
    return this.currentMs;
  }

  /**
   * Moves the clock forward to `timeMs`. The same time is allowed (several events can share an
   * instant); an earlier one is a bug in the caller and raises an error.
   */
  advanceTo(timeMs: number): void {
    assertValidTime(timeMs, "time");
    if (timeMs < this.currentMs) {
      throw new ExecutionError(
        "CLOCK_MOVED_BACKWARDS",
        `The clock is at ${String(this.currentMs)} ms and cannot move back to ${String(timeMs)} ms.`,
      );
    }
    this.currentMs = timeMs;
  }

  /**
   * Whether an event may still be scheduled for `timeMs`: it must not be before the present.
   */
  canSchedule(timeMs: number): boolean {
    return Number.isFinite(timeMs) && timeMs >= this.currentMs;
  }
}

function assertValidTime(timeMs: number, label: string): void {
  if (!Number.isFinite(timeMs) || timeMs < 0) {
    throw new ExecutionError(
      "INVALID_SIMULATION_TIME",
      `The ${label} must be a finite number of milliseconds that is not negative (got ${String(timeMs)}).`,
    );
  }
}
