import { ExecutionError } from "@scalelab/simulation-core";
import type { VirtualClock } from "../clock/virtual-clock";
import { EventQueue } from "../events/event-queue";
import { eventPriority, type SimulationEvent } from "../events/simulation-events";

/** Identifies a scheduled event, so that it can be cancelled before it happens. */
export type EventHandle = number;

/** Default bound on the events one run may process. */
export const DEFAULT_MAX_EVENTS = 50_000_000;
/** Default bound on the events that may happen without the clock moving: a loop in zero time. */
export const DEFAULT_MAX_EVENTS_AT_SAME_INSTANT = 1_000_000;
/** Default bound on the events waiting to happen, which is what the memory of a run depends on. */
export const DEFAULT_MAX_PENDING_EVENTS = 5_000_000;

export interface EventSchedulerOptions {
  readonly clock: VirtualClock;
  /** The run fails once it would process more events than this. */
  readonly maxEvents?: number;
  /** The run fails once this many events happen one after the other at the same instant. */
  readonly maxEventsAtSameInstant?: number;
  /** The run fails once this many events are waiting to happen. */
  readonly maxPendingEvents?: number;
}

interface PendingEvent {
  readonly handle: EventHandle;
  readonly event: SimulationEvent;
}

/**
 * Schedules events on the virtual clock and dispatches them in order, one at a time. It is the
 * only thing that moves the clock: each dispatch advances the clock to the time of the event.
 */
export class EventScheduler {
  private readonly queue = new EventQueue<PendingEvent>();
  private readonly live = new Set<EventHandle>();
  private readonly clock: VirtualClock;
  private readonly maxEvents: number;
  private readonly maxEventsAtSameInstant: number;
  private readonly maxPendingEvents: number;
  private sameInstantEvents = 0;
  private lastDispatchMs = Number.NEGATIVE_INFINITY;
  private nextHandle = 0;
  private dispatched = 0;

  constructor(options: EventSchedulerOptions) {
    this.clock = options.clock;
    this.maxEvents = options.maxEvents ?? DEFAULT_MAX_EVENTS;
    this.maxEventsAtSameInstant =
      options.maxEventsAtSameInstant ?? DEFAULT_MAX_EVENTS_AT_SAME_INSTANT;
    this.maxPendingEvents = options.maxPendingEvents ?? DEFAULT_MAX_PENDING_EVENTS;
  }

  /** Events waiting to happen, not counting those that were cancelled. */
  get pendingCount(): number {
    return this.live.size;
  }

  /** Events dispatched so far. */
  get dispatchedCount(): number {
    return this.dispatched;
  }

  /** Schedules an event at an absolute virtual time, which cannot be in the past. */
  scheduleAt(timeMs: number, event: SimulationEvent): EventHandle {
    if (!this.clock.canSchedule(timeMs)) {
      throw new ExecutionError(
        "EVENT_SCHEDULED_IN_THE_PAST",
        `An event cannot be scheduled for ${String(timeMs)} ms when the clock is at ${String(this.clock.now())} ms.`,
      );
    }
    if (this.live.size >= this.maxPendingEvents) {
      throw new ExecutionError(
        "PENDING_EVENTS_EXCEEDED",
        `More than ${String(this.maxPendingEvents)} events are waiting to happen: the simulation is growing without bound.`,
      );
    }
    const handle = this.nextHandle;
    this.nextHandle += 1;
    this.live.add(handle);
    this.queue.push({ timeMs, priority: eventPriority(event), payload: { handle, event } });
    return handle;
  }

  /** Schedules an event after a delay from the current virtual time. */
  scheduleAfter(delayMs: number, event: SimulationEvent): EventHandle {
    return this.scheduleAt(this.clock.now() + delayMs, event);
  }

  /** Cancels an event that has not happened yet. Returns false if it already happened or was cancelled. */
  cancel(handle: EventHandle): boolean {
    return this.live.delete(handle);
  }

  /** Forgets every event that is waiting to happen. */
  clear(): void {
    this.live.clear();
  }

  /** The time of the next event, or null when nothing is left. */
  peekTime(): number | null {
    this.discardCancelled();
    return this.queue.peek()?.timeMs ?? null;
  }

  /**
   * Dispatches the next event: moves the clock to its time and hands it to `handler`. Returns
   * false when there was nothing to dispatch.
   *
   * @throws ExecutionError when the run would exceed its event budget.
   */
  step(handler: (event: SimulationEvent) => void): boolean {
    this.discardCancelled();
    const entry = this.queue.peek();
    if (entry === undefined) {
      return false;
    }
    if (this.dispatched >= this.maxEvents) {
      throw new ExecutionError(
        "EVENT_BUDGET_EXCEEDED",
        `The simulation processed ${String(this.maxEvents)} events without finishing.`,
      );
    }
    this.queue.pop();
    this.live.delete(entry.payload.handle);
    this.clock.advanceTo(entry.timeMs);
    this.sameInstantEvents = entry.timeMs === this.lastDispatchMs ? this.sameInstantEvents + 1 : 0;
    this.lastDispatchMs = entry.timeMs;
    if (this.sameInstantEvents >= this.maxEventsAtSameInstant) {
      throw new ExecutionError(
        "ZERO_TIME_LOOP",
        `More than ${String(this.maxEventsAtSameInstant)} events happened at ${String(entry.timeMs)} ms without time moving: the simulation is stuck in a loop.`,
      );
    }
    this.dispatched += 1;
    handler(entry.payload.event);
    return true;
  }

  /**
   * Dispatches events until none is left, or until the next one is after `untilMs` (it stays
   * scheduled). Returns how many events were dispatched by this call.
   */
  run(handler: (event: SimulationEvent) => void, untilMs = Number.POSITIVE_INFINITY): number {
    const before = this.dispatched;
    for (;;) {
      const next = this.peekTime();
      if (next === null || next > untilMs) {
        return this.dispatched - before;
      }
      this.step(handler);
    }
  }

  private discardCancelled(): void {
    for (let head = this.queue.peek(); head !== undefined; head = this.queue.peek()) {
      if (this.live.has(head.payload.handle)) {
        return;
      }
      this.queue.pop();
    }
  }
}
