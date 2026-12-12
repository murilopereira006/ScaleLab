import type { TraceDraft } from "@scalelab/simulation-core";
import type { CallId, RequestId } from "../events/simulation-events";
import type { EventHandle } from "../scheduler/event-scheduler";

/** A request from the moment it arrives until its work is over. */
export interface RequestRecord {
  readonly id: RequestId;
  /** A request comes from a client; a job is the work behind a message and has no client. */
  readonly kind: "request" | "job";
  /** For a job, the channel its message came through. */
  readonly channelKey: string | null;
  /** For a job, the replica of the worker that took it, when the worker has replicas. */
  readonly jobReplica: number | null;
  readonly classIndex: number;
  /**
   * The version of the paths of the classes the request was born in. A run that changes its
   * architecture (a cache added) starts a new version for the requests that arrive after; the
   * ones already in the system finish on the path they began with.
   */
  readonly generation: number;
  readonly arrivalMs: number;
  /** `timed-out`: the client gave up, so any work still running is orphan work. */
  status: "active" | "timed-out";
  /** The event that will make the client give up, while it is still pending. */
  timeoutHandle: EventHandle | null;
  /** The call being worked on, the deepest one of the chain of callers. */
  leafCallId: CallId | null;
  /** The user of a closed workload who sent it, who sends the next when it ends. */
  readonly userId: number | null;
  /** The trace being built when the request was chosen for one, until it ends. */
  trace: TraceDraft | null;
  /** False for a request that arrived during the warm-up: it is simulated but not measured. */
  readonly measured: boolean;
  /** A cache hit ends the path: steps after this one are not run. Infinity until a hit. */
  cutoffStep: number;
}

/** Where a call is, which says what it holds and how to take it out. */
export type CallPhase =
  | "in-flight"
  | "waiting-slot"
  | "waiting-connection"
  | "waiting-cpu"
  | "computing"
  | "waiting-children";

/** One step of a request being run by one node. */
export interface CallRecord {
  readonly id: CallId;
  readonly requestId: RequestId;
  readonly classIndex: number;
  /** The version of the path this call belongs to (that of its request). */
  readonly generation: number;
  readonly stepIndex: number;
  /** The call that made this one, or null for the first step. */
  readonly parentCallId: CallId | null;
  /** Position, among the steps this one calls, of the next call to make. */
  nextChild: number;
  /** Whether the call holds one of the concurrency slots of its node. */
  holdsSlot: boolean;
  /** 0 for the first attempt of the step, 1 for the first retry, and so on. */
  readonly attempt: number;
  /**
   * True once the caller stopped waiting for this call (its edge timed out) or it descends from
   * one that did: the work goes on, but nobody receives its answer.
   */
  abandoned: boolean;
  /** The event that fires when the edge timeout of this attempt runs out, while pending. */
  timeoutHandle: EventHandle | null;
  /** Which replica of the node the call goes to, when the node is balanced replica by replica. */
  replica: number;
  /** True when the replica was decided before the call arrived (a worker taking a message). */
  preselected: boolean;
  /** The channel whose queue the call is waiting to publish to, while it is blocked. */
  blockedOn: string | null;
  phase: CallPhase;
  /** When the call was made, before the network delay. */
  startedMs: number;
  /** When the call got what it needed to start work (a slot, a connection). */
  serviceStartedMs: number;
  /** When the call reached its node, to measure how long it spent there. */
  arrivedAtNodeMs: number;
  /** Pieces of work the step still has to finish: CPU, connection hold, disk. */
  parts: number;
  /** Whether the call holds a core of its node (and so must give it back). */
  cpuHeld: boolean;
  /** Whether its CPU work runs on the shared CPU of the host. */
  hostCpuTask: boolean;
  /** Whether its disk operations are running on a shared disk. */
  diskTask: boolean;
  holdsConnection: boolean;
  /** The event that ends the time the call keeps its connection, while pending. */
  holdHandle: EventHandle | null;
  /** The event the call is waiting for (its arrival or the end of its CPU work), if any. */
  handle: EventHandle | null;
  /** CPU work of the call, in milliseconds of one core, once it was drawn. */
  workMs: number;
}
