import type { CallId, RequestId } from "../events/simulation-events";
import type { EventHandle } from "../scheduler/event-scheduler";

/** A request from the moment it arrives until its work is over. */
export interface RequestRecord {
  readonly id: RequestId;
  readonly classIndex: number;
  readonly arrivalMs: number;
  /** `timed-out`: the client gave up, so any work still running is orphan work. */
  status: "active" | "timed-out";
  /** The event that will make the client give up, while it is still pending. */
  timeoutHandle: EventHandle | null;
  /** The call being worked on, the deepest one of the chain of callers. */
  leafCallId: CallId | null;
}

/** Where a call is, which says what it holds and how to take it out. */
export type CallPhase =
  "in-flight" | "waiting-slot" | "waiting-cpu" | "computing" | "waiting-children";

/** One step of a request being run by one node. */
export interface CallRecord {
  readonly id: CallId;
  readonly requestId: RequestId;
  readonly classIndex: number;
  readonly stepIndex: number;
  /** The call that made this one, or null for the first step. */
  readonly parentCallId: CallId | null;
  /** Position, among the steps this one calls, of the next call to make. */
  nextChild: number;
  /** Whether the call holds one of the concurrency slots of its node. */
  holdsSlot: boolean;
  phase: CallPhase;
  /** The event the call is waiting for (its arrival or the end of its CPU work), if any. */
  handle: EventHandle | null;
  /** CPU work of the call, in milliseconds of one core, once it was drawn. */
  workMs: number;
}
