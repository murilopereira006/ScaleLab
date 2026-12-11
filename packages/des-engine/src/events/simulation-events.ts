import { assertNever } from "@scalelab/simulation-core";

/** Identifies one request for the whole run. Requests are numbered in order of arrival. */
export type RequestId = number;

/**
 * Identifies one call: a request asking one step of its path to run. A request has one call per
 * step it reaches, so a call is the unit that waits, holds resources and completes.
 */
export type CallId = number;

/** A request of one class enters the system. The source schedules its own next arrival. */
export interface RequestArrivalEvent {
  readonly type: "request-arrival";
  /** Index of the arrival source: one per request class. */
  readonly sourceIndex: number;
}

/** A call reaches the node that runs its step, after the network delay of the edge. */
export interface CallArriveEvent {
  readonly type: "call-arrive";
  readonly callId: CallId;
}

/** The CPU work of a call finishes. */
export interface CpuCompleteEvent {
  readonly type: "cpu-complete";
  readonly callId: CallId;
}

/** A call has kept its connection or concurrency slot for as long as its step asks. */
export interface HoldCompleteEvent {
  readonly type: "hold-complete";
  readonly callId: CallId;
}

/** The response of a call reaches the caller (or the client), after the network delay. */
export interface CallReturnEvent {
  readonly type: "call-return";
  readonly callId: CallId;
}

/**
 * The client gives up on a request. Whatever the request already started downstream keeps
 * running unless an edge on the way propagates the deadline.
 */
export interface ClientTimeoutEvent {
  readonly type: "client-timeout";
  readonly requestId: RequestId;
}

/** Everything that can happen in a run. Handlers must cover every member (see `assertNever`). */
export type SimulationEvent =
  | RequestArrivalEvent
  | CallArriveEvent
  | CpuCompleteEvent
  | HoldCompleteEvent
  | CallReturnEvent
  | ClientTimeoutEvent;

export type SimulationEventType = SimulationEvent["type"];

/**
 * Which event goes first when several happen at the same instant: lower runs first. Work that
 * finishes frees resources before the arrivals of that instant look for them, which makes the
 * outcome of a tie a rule of the model and not an accident of the order of scheduling.
 */
export function eventPriority(event: SimulationEvent): number {
  switch (event.type) {
    case "cpu-complete":
      return 0;
    case "hold-complete":
      return 1;
    case "call-return":
      return 2;
    case "client-timeout":
      return 3;
    case "call-arrive":
      return 4;
    case "request-arrival":
      return 5;
    default:
      return assertNever(event);
  }
}
