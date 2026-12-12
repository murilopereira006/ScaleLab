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
  /** Which set of sources scheduled it: arrivals of a set that was replaced are ignored. */
  readonly epoch: number;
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

/** The next task running on a shared resource (a host's CPU, a disk) finishes (ADR 0010). */
export interface PoolCompleteEvent {
  readonly type: "pool-complete";
  readonly poolId: string;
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

/** The caller of a call gives up on that attempt, after the timeout of the edge. */
export interface CallTimeoutEvent {
  readonly type: "call-timeout";
  readonly callId: CallId;
}

/** The backoff of a failed call is over: its caller tries again. */
export interface RetryDueEvent {
  readonly type: "retry-due";
  readonly requestId: RequestId;
  /** The call that makes the new attempt, or null when it is the client. */
  readonly parentCallId: CallId | null;
  readonly stepIndex: number;
  /** Number of the new attempt: 1 for the first retry. */
  readonly attempt: number;
}

/** The oldest message of a channel has stayed in the queue as long as the retention allows. */
export interface MessageExpireEvent {
  readonly type: "message-expire";
  readonly channelKey: string;
}

/** A user of a closed workload is done thinking and sends the next request. */
export interface UserReadyEvent {
  readonly type: "user-ready";
  readonly userId: number;
}

/** The warm-up is over: from here the run is measured. */
export interface WarmupEndEvent {
  readonly type: "warmup-end";
}

/** A node stops working (and with it, everything nested in it). */
export interface NodeFailureEvent {
  readonly type: "node-failure";
  readonly nodeId: string;
  /** Only this replica fails, when the node is balanced replica by replica. */
  readonly replicaIndex?: number;
}

/** A failed node comes back. */
export interface NodeRecoveryEvent {
  readonly type: "node-recovery";
  readonly nodeId: string;
  readonly replicaIndex?: number;
}

/** The architecture changes (a node is scaled, a cache is added): the run adopts the new one. */
export interface ReconfigureEvent {
  readonly type: "reconfigure";
  /** The intervention that makes it happen. */
  readonly interventionId: string;
}

/**
 * Work that was waiting at a node before it began to be simulated one by one ends: the cores it
 * occupied are given back.
 */
export interface SeedReleaseEvent {
  readonly type: "seed-release";
  readonly nodeId: string;
  readonly replicaIndex: number | null;
  readonly units: number;
}

/** A load balancer finds out that a replica went down, or that it is back, and acts on it. */
export interface HealthUpdateEvent {
  readonly type: "health-update";
  readonly nodeId: string;
  readonly replicaIndex: number;
}

/** Everything that can happen in a run. Handlers must cover every member (see `assertNever`). */
export type SimulationEvent =
  | RequestArrivalEvent
  | CallArriveEvent
  | CpuCompleteEvent
  | PoolCompleteEvent
  | HoldCompleteEvent
  | CallReturnEvent
  | ClientTimeoutEvent
  | CallTimeoutEvent
  | RetryDueEvent
  | MessageExpireEvent
  | NodeFailureEvent
  | NodeRecoveryEvent
  | HealthUpdateEvent
  | WarmupEndEvent
  | UserReadyEvent
  | ReconfigureEvent
  | SeedReleaseEvent;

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
    case "pool-complete":
      return 1;
    case "hold-complete":
      return 2;
    case "call-return":
      return 3;
    case "client-timeout":
      return 4;
    case "call-timeout":
      return 5;
    case "retry-due":
      return 6;
    case "message-expire":
      return 7;
    case "node-failure":
      return 8;
    case "node-recovery":
      return 9;
    case "health-update":
      return 10;
    case "warmup-end":
      return 11;
    case "call-arrive":
      return 12;
    case "request-arrival":
      return 13;
    case "user-ready":
      return 14;
    case "reconfigure":
      return 15;
    case "seed-release":
      return 16;
    default:
      return assertNever(event);
  }
}
